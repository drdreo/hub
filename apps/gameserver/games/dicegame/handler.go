package dicegame

import (
	"context"
	"encoding/json"
	"errors"
	"gameserver/internal/interfaces"
	"gameserver/internal/protocol"
	"math/rand"
	"slices"
	"time"

	// 	"math/rand"

	"github.com/rs/zerolog/log"
)

type BustedResponse struct {
	ClientID string `json:"clientId"`
	Name     string `json:"name"`
}

func NewDiceGame() *DiceGame {
	return &DiceGame{BustDelay: 4 * time.Second, AwayTime: 6 * time.Second}
}

func RegisterDiceGame(r interfaces.GameRegistry) {
	g := NewDiceGame()
	r.RegisterGame(g)
}

// Type returns the game type
func (g *DiceGame) Type() string {
	return "dicegame"
}

// InitializeRoom sets up a new room with the initial game state
func (g *DiceGame) InitializeRoom(ctx context.Context, room interfaces.Room, options json.RawMessage) error {
	// Create initial game state
	state := GameState{
		Players:      make(map[string]*Player),
		Dice:         make([]int, 0, 6),
		SelectedDice: make([]int, 0),
		SetAside:     make([]int, 0),
		Started:      false,
		CurrentTurn:  "",
		Winner:       "",
		TargetScore:  3000,
	}

	room.SetState(&state)
	return nil
}

func (g *DiceGame) OnClientJoin(client interfaces.Client, room interfaces.Room, options interfaces.CreateRoomOptions) {
	state := room.State().(*GameState)

	// Somebody who left and joins again on the same connection still has the seat
	if player, exists := state.Players[client.ID()]; exists {
		player.comeBack()
		if state.CurrentTurn == player.ID {
			g.expectMove(room, state)
		}
		broadcastGameState(room)
		return
	}

	// Only allow 2 players
	if len(state.Players) >= 2 {
		client.Send(protocol.NewErrorResponse("error", "Game is full"))
		return
	}

	g.AddPlayer(client.ID(), options.PlayerName, state)

	// If we now have 2 players, start the game
	if len(state.Players) == 2 {
		g.start(state)
		g.expectMove(room, state)
	}

	room.SetState(state)

	// Broadcast updated state to all clients
	broadcastGameState(room)
}

func (g *DiceGame) OnBotAdd(client interfaces.Client, room interfaces.Room, reg interfaces.GameRegistry) (interfaces.Client, string, error) {
	state := room.State().(*GameState)
	if state.Started {
		return nil, "", errors.New("game already started")
	}
	bot := NewDiceGameBot(g, reg)

	return bot.BotClient, getBotName(), nil
}

func (g *DiceGame) OnClientLeave(client interfaces.Client, room interfaces.Room) {
	state := room.State().(*GameState)
	if !state.Started {
		delete(state.Players, client.ID()) // free for somebody else
	} else if player, exists := state.Players[client.ID()]; exists {
		player.awaySince = time.Now()
		player.left = true
	}
	// after a bust the turn already ends on its own
	if state.CurrentTurn == client.ID() && !state.Busted {
		log.Info().Str("clientId", client.ID()).Msg("client left. Ending players turn")
		g.forfeitTurn(room, state)
	}
	room.SetState(state)
}

// OnClientReconnect handles reconnecting a client to the game
func (g *DiceGame) OnClientReconnect(client interfaces.Client, room interfaces.Room, oldClientID string) error {
	state := room.State().(*GameState)

	// Check if the old client ID was a player in this game
	playerInfo, exists := state.Players[oldClientID]
	if !exists {
		return errors.New("no player found with provided ID")
	}

	if state.Winner != "" {
		return errors.New("game already ended")
	}

	// Replace the old client ID with the new one, maintaining the same player info
	delete(state.Players, oldClientID)
	playerInfo.ID = client.ID()
	playerInfo.comeBack()
	state.Players[client.ID()] = playerInfo

	// If it was this player's turn, update the current turn
	if state.CurrentTurn == oldClientID {
		state.CurrentTurn = client.ID()
		g.expectMove(room, state)
	}

	room.SetState(state)

	// tell the new client the game state
	msg := protocol.NewSuccessResponse("game_state", state)
	client.Send(msg)
	return nil
}

func (g *DiceGame) HandleMessage(client interfaces.Client, room interfaces.Room, msgType string, payload []byte) error {
	state := room.State().(*GameState)
	// Validate it's the player's turn
	if state.CurrentTurn != client.ID() {
		client.Send(protocol.NewErrorResponse("error", ErrNotYourTurn.Error()))
		return ErrNotYourTurn
	}
	if state.Busted {
		return ErrBusted
	}

	log.Debug().Str("type", msgType).Bytes("payload", payload).Msg("handling message")

	// dice are 0 until they are rolled, and again once some of them were set aside
	rolled := slices.ContainsFunc(state.Dice, func(die int) bool { return die != 0 })
	switch msgType {
	case "roll":
		if rolled {
			return ErrNothingSetAside
		}
		if busted := g.handleRoll(room); busted {
			log.Info().Msgf("%s busted on roll", state.Players[state.CurrentTurn].Name)

			bustedPlayer := state.Players[state.CurrentTurn]
			// Schedule the turn end after a delay to allow for animations
			room.After(g.BustDelay, func() {
				room.Broadcast(protocol.NewSuccessResponse("busted", &BustedResponse{
					ClientID: bustedPlayer.ID, // may have changed with a reconnect
					Name:     bustedPlayer.Name,
				}))
				g.forfeitTurn(room, state)
			})
		}
	case "select":
		if !rolled {
			return ErrNotRolled
		}
		var action SelectActionPayload
		if len(payload) > 0 {
			if err := json.Unmarshal(payload, &action); err != nil {
				log.Error().Str("error", err.Error()).Msg(ErrSelectPayloadInvalid.Error())
				return ErrSelectPayloadInvalid
			}
		}

		log.Debug().Int("diceIndex", action.DiceIndex).Int("length", len(state.Dice)).Msg("select coming in")

		if err := g.handleSelect(room, action); err != nil {
			log.Error().Int("diceIndex", action.DiceIndex).Int("length", len(state.Dice)).Err(err).Msg(ErrSelectInvalid.Error())
			return ErrSelectInvalid
		}
	case "set_aside":
		if !rolled {
			return ErrNotRolled
		}
		var action SetAsideActionPayload
		if len(payload) > 0 {
			if err := json.Unmarshal(payload, &action); err != nil {
				log.Error().Err(err).Msg(ErrSetAsidePayloadInvalid.Error())
				return ErrSetAsidePayloadInvalid
			}
		}

		log.Info().Bool("endTurn", action.EndTurn).Ints("selectedDice", state.SelectedDice).Ints("dice", state.Dice).Msg("setting dice aside")

		if err := g.handleSetAside(room, action.EndTurn); err != nil {
			log.Error().Err(err).Msg(ErrSetAsideInvalid.Error())
			return ErrSetAsideInvalid
		}
	case "end_turn":
		// dice of the last roll have to be set aside first
		if rolled || state.Players[state.CurrentTurn].RoundScore == 0 {
			return ErrNothingToBank
		}
		g.handleEndTurn(room)
	default:
		client.Send(protocol.NewErrorResponse("error", "Unknown message type: "+msgType))
	}

	broadcastGameState(room)
	return nil
}

// broadcastGameState sends the current game state to all clients in the room
func broadcastGameState(room interfaces.Room) {
	state := room.State()

	msg := protocol.NewSuccessResponse("game_state", state)
	room.Broadcast(msg)
}

func getBotName() string {
	botNames := []string{
		"Andrew",
		"Hans",
		"Henry",
		"Katherine",
		"Janek",
		"Bartholomew",
		"Archibald",
		"Gul Asch",
		"Friedrich",
		"Fritz",
		"Esther",
		"Konrad",
		"Bara",
		"Ignatius",
		"Pavlena",
	}

	randomIndex := rand.Intn(len(botNames))
	return botNames[randomIndex]
}

var (
	ErrNotYourTurn            = errors.New("not your turn")
	ErrBusted                 = errors.New("busted")
	ErrNotRolled              = errors.New("roll the dice first")
	ErrNothingSetAside        = errors.New("set dice aside before rolling again")
	ErrNothingToBank          = errors.New("set dice aside before ending the turn")
	ErrSelectPayloadInvalid   = errors.New("select payload invalid")
	ErrSelectInvalid          = errors.New("select invalid")
	ErrSetAsidePayloadInvalid = errors.New("set aside payload invalid ")
	ErrSetAsideInvalid        = errors.New("set aside invalid")
)
