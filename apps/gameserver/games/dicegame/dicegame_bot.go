package dicegame

import (
	"encoding/json"
	"errors"
	"gameserver/internal/client"
	"gameserver/internal/interfaces"
	"gameserver/internal/protocol"
	"github.com/google/uuid"
	"slices"
	"time"

	"github.com/rs/zerolog/log"
)

const BOT_DELAY = 2000 // 2 second delay for bot actions

type DiceGameBot struct {
	*client.BotClient
	game   *DiceGame
	myTurn bool
	busted bool
}

func NewDiceGameBot(game *DiceGame, reg interfaces.GameRegistry) *DiceGameBot {
	id := uuid.New().String() // create random id
	bot := &DiceGameBot{
		BotClient: client.NewBotClient(id, reg),
		game:      game,
		myTurn:    false,
		busted:    false,
	}
	bot.SetMessageHandler(bot.handleMessage)
	return bot
}

func (b *DiceGameBot) handleMessage(message *protocol.Response) {
	// First check if we should still process this message
	if b.Context().Err() != nil {
		log.Debug().Str("botId", b.ID()).Msg("Context canceled, ignoring message")
		return
	}

	switch message.Type {
	case "game_state":
		gameState, ok := b.getGameState(message)
		if !ok {
			return
		}

		canMove := false
		b.inRoom(func() { canMove = b.canMove(gameState) })
		if canMove {
			b.makeNextMove(gameState)
		}

	case "busted":
		data, _ := message.Data.(*BustedResponse)

		// Check for bust and if it includes the bots ID
		b.inRoom(func() {
			if b.myTurn && data.ClientID == b.ID() {
				log.Warn().Msg("Bot detected bust and will wait for turn to end")
				b.busted = true
			}
		})

	// ignore these events
	case "error":
	case "client_join":
	case "client_joined":
	case "client_left":

	default:
		log.Warn().Str("type", message.Type).Str("botId", b.ID()).Msg("bot did not handle message")
	}
}

// inRoom runs fn as a game event. The bot handles messages in its own goroutines and shares the game state
// with the room, so it may only look at that state (and its own flags) in here. fn must not send actions.
func (b *DiceGameBot) inRoom(fn func()) {
	room := b.Room()
	if room == nil {
		return
	}
	room.Run(func() error {
		fn()
		return nil
	})
}

func (b *DiceGameBot) canMove(state *GameState) bool {
	if !state.Started {
		return false
	}

	b.checkBotTurn(state)

	if !b.myTurn {
		// do nothing
		log.Debug().Msg("not my turn, chilling")
		return false
	}
	// Don't make moves if we're busted
	if b.busted {
		log.Debug().Msg("i am busted, chilling")
		return false
	}
	return true
}

func (b *DiceGameBot) getGameState(message *protocol.Response) (*GameState, bool) {
	gameState, ok := message.Data.(*GameState)
	if !ok {
		log.Error().Str("type", message.Type).Str("botId", b.ID()).Msg("bot could not handle data")
	}

	return gameState, ok
}

func (b *DiceGameBot) makeNextMove(state *GameState) {
	// Add a small delay to simulate thinking
	time.Sleep(BOT_DELAY * time.Millisecond)
	log.Debug().Msg("deciding on next move")

	if err := b.checkRoomStatus(); err != nil {
		// cancel move processing if the room is invalid (closed, ...)
		log.Debug().Msg("room is not okay: " + err.Error())
		return
	}

	var action string
	var payload any
	b.inRoom(func() { action, payload = b.decideMove(state) })

	if action != "" {
		b.sendAction(action, payload)
	}
}

// decideMove returns the next action, or an empty one if there is nothing to do
func (b *DiceGameBot) decideMove(state *GameState) (action string, payload any) {
	log.Debug().Ints("dice", state.Dice).Msg("current dice")

	// 1. Check roll condition
	if b.shouldRoll(state) {
		return "roll", nil
	}

	// 2. Select all scoring dice, one at a time
	for _, idx := range scoringDice(state.Dice) {
		if !slices.Contains(state.SelectedDice, idx) {
			log.Debug().Int("scoringIdx", idx).Msg("selecting dice")
			return "select", map[string]int{"diceIndex": idx}
		}
	}

	// 3. Set dice aside
	if len(state.SelectedDice) > 0 {
		log.Debug().Ints("selectedDice", state.SelectedDice).Msg("setting dice aside")

		// Decide whether to end turn based on risk assessment
		endTurn := b.shouldEndTurn(state)
		return "set_aside", map[string]bool{"endTurn": endTurn}
	}

	log.Warn().
		Ints("dice", state.Dice).
		Ints("selectedIdx", state.SelectedDice).
		Msg("Bot should already have ended turn, but did not. Maybe we couldnt find a combination?")
	return "", nil
}

// scoringDice returns the indexes of all dice that are worth points: a run, sets of three or more, ones and fives
func scoringDice(dice []int) []int {
	counts := make(map[int]int)
	for _, die := range dice {
		counts[die]++
	}
	inRun := make(map[int]bool)
	for _, run := range [][2]int{{1, 6}, {1, 5}, {2, 6}} {
		if containsRun(dice, run[0], run[1]) {
			for die := run[0]; die <= run[1]; die++ {
				inRun[die] = true
			}
			break
		}
	}

	var indexes []int
	for idx, die := range dice {
		if die == 1 || die == 5 || counts[die] >= 3 || inRun[die] {
			indexes = append(indexes, idx)
		}
		inRun[die] = false // a run needs each number once
	}
	return indexes
}

// shouldEndTurn decides if the bot banks its points together with the selected dice
func (b *DiceGameBot) shouldEndTurn(state *GameState) bool {
	if me := state.Players[b.ID()]; me != nil && me.Score+me.RoundScore+me.TurnScore >= state.TargetScore {
		return true
	}
	// few dice are left to roll, so a bust is likely
	return len(state.SetAside)+len(state.SelectedDice) >= 3
}

func (b *DiceGameBot) checkBotTurn(state *GameState) {
	log.Debug().Msg("checking bot turn")
	// check if bot is the current turn
	if state.CurrentTurn == b.ID() {
		log.Debug().Msg("detected its my turn")
		b.myTurn = true
	} else if b.myTurn {
		log.Debug().Msg("no longer my turn, cleaning up")
		// Reset flags when it's no longer the bot's turn
		b.myTurn = false
		b.busted = false
	}
}

func (b *DiceGameBot) sendAction(action string, payload any) error {
	messageData, _ := json.Marshal(payload)
	if err := b.SendMessage(action, messageData); err != nil {
		log.Error().Err(err).Str("action", action).Msg("failed to send action")
		return err
	}
	return nil
}

func (b *DiceGameBot) checkRoomStatus() error {
	// Check context before proceeding
	if b.Context().Err() != nil {
		log.Debug().Str("botId", b.ID()).Msg("Context canceled, not making moves")
		return errors.New("context canceled")
	}

	// Additionally check if the room is still valid
	room := b.Room()
	if room == nil || room.IsClosed() {
		log.Debug().Str("botId", b.ID()).Msg("Room is closed or nil, not making moves")
		return errors.New("room is closed")
	}

	return nil
}

func (b *DiceGameBot) shouldRoll(state *GameState) bool {
	// If we have invalid dice (unrolled), roll the dice
	if b.allDiceInvalid(state.Dice) {
		return true
	}
	return false
}

func (b *DiceGameBot) allDiceInvalid(dice []int) bool {
	for _, die := range dice {
		if die != 0 {
			return false
		}
	}

	return true
}
