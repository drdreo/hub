package owe_drahn

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"sort"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"

	"gameserver/games/owe_drahn/database"
	"gameserver/games/owe_drahn/models"
	"gameserver/games/owe_drahn/utils"
	"gameserver/internal/dice"
	"gameserver/internal/interfaces"
	"gameserver/internal/testicles"
)

const (
	// minPlayers needed to start. A single player has nobody to win against.
	minPlayers = 2
	// dbTimeout limits how long a slow database can hold up a room
	dbTimeout = 10 * time.Second
	// maxBet keeps amounts in a range in which balances add up exactly
	maxBet = 1_000_000
	// maxOpenSideBets is how many pending and accepted side bets a player can have proposed.
	// Clients get the list of all bets with every update.
	maxOpenSideBets = 10
	// minValueToLoseLife is the lowest value at which a player can give up a life instead of rolling
	minValueToLoseLife = 10
)

var errBetTooHigh = fmt.Errorf("the highest bet is %d", maxBet)

type Game struct {
	dbService database.Database
	AwayTime  time.Duration // see awayTime
	PlayDelay time.Duration // see playDelay
}

type GameState struct {
	mu           sync.RWMutex
	Ctx          context.Context
	Players      map[string]*Player
	PlayerOrder  []string
	Started      bool
	CurrentTurn  string
	Over         bool
	CurrentValue int
	MainBet      float64
	Rolls        []models.Roll
	SideBets     []*models.SideBet
	StartedAt    time.Time
	FinishedAt   time.Time
	turnTimer    int // number of the only valid timer that plays for an absent player
}

type GameStateDTO struct {
	Players      []*Player         `json:"players"`
	Started      bool              `json:"started"`
	CurrentTurn  string            `json:"currentTurn"`
	Over         bool              `json:"over"`
	CurrentValue int               `json:"currentValue"`
	MainBet      float64           `json:"mainBet"`
	SideBets     []*models.SideBet `json:"sideBets"`
}

func (s *GameState) ToDTO() *GameStateDTO {
	return &GameStateDTO{
		Players:      mapPlayersToArray(s.Players, s.PlayerOrder),
		Started:      s.Started,
		Over:         s.Over,
		CurrentValue: s.CurrentValue,
		MainBet:      s.MainBet,
		CurrentTurn:  s.CurrentTurn,
		SideBets:     s.SideBets,
	}
}

func (s *GameState) ToDBGame() models.DBGame {
	return models.DBGame{
		Players:    mapPlayersToFormattedPlayers(mapPlayersToArray(s.Players, s.PlayerOrder)),
		StartedAt:  s.StartedAt,
		FinishedAt: s.FinishedAt,
		Rolls:      s.Rolls,
	}
}

type HandshakePayload struct {
	UserID string `json:"uid"`
}

type NextPlayerPayload struct {
	NextPlayerId string `json:"nextPlayerId"`
}

type SidebetProposalPayload struct {
	OpponentId string  `json:"opponentId"`
	Amount     float64 `json:"amount"`
}

type SidebetIdPayload struct {
	BetId string `json:"betId"`
}

type MainBetPayload struct {
	Amount float64 `json:"amount"`
}

func (g *Game) AddPlayer(id string, name string, state *GameState) {
	state.Players[id] = NewPlayer(id, name)
	state.PlayerOrder = append(state.PlayerOrder, id)
}

func (g *Game) GetPlayer(id string, state *GameState) *Player {
	return state.Players[id]
}

func (g *Game) RemovePlayer(clientId string, room interfaces.Room) {
	state := room.State().(*GameState)
	playerName := state.Players[clientId].Name
	delete(state.Players, clientId)

	// Remove from player order
	for i, id := range state.PlayerOrder {
		if id == clientId {
			state.PlayerOrder = append(state.PlayerOrder[:i], state.PlayerOrder[i+1:]...)
			break
		}
	}

	g.broadcastGameEvent(room, "playerLeft", interfaces.M{
		"username": playerName,
	})
}

// GetPlayersAlive returns all players that are still alive
func (g *Game) GetPlayersAlive(state *GameState) []*Player {
	alivePlayers := make([]*Player, 0)
	for _, player := range state.Players {
		if player.Life > 0 {
			alivePlayers = append(alivePlayers, player)
		}
	}
	return alivePlayers
}

// GetPlayersRegistered returns all players that are registered (Google login)
func (g *Game) GetPlayersRegistered(state *GameState) []*Player {
	registeredPlayers := make([]*Player, 0)
	for _, player := range state.Players {
		if player.UserID != "" {
			registeredPlayers = append(registeredPlayers, player)
		}
	}
	return registeredPlayers
}

func (g *Game) GetCurrentPlayer(state *GameState) *Player {
	return state.Players[state.CurrentTurn]
}

func (g *Game) IsPlayersTurn(id string, state *GameState) bool {
	return state.CurrentTurn == id
}

func (g *Game) IsPlayerConnected(id string, state *GameState) bool {
	return state.Players[id].IsConnected
}

func (g *Game) IsEveryoneReady(state *GameState) bool {
	for _, player := range state.Players {
		if !player.IsReady {
			return false
		}
	}
	return true
}

// IsPlayer checks if the given client id is an actual player
func (g *Game) IsPlayer(id string, state *GameState) bool {
	for _, player := range state.Players {
		if player.ID == id {
			return true
		}
	}
	return false
}

func (g *Game) HasPlayers(state *GameState) bool {
	return len(state.Players) > 0
}

func (g *Game) reset(state *GameState) {
	log.Info().Msg("resetting game")

	state.Started = false
	state.Over = false
	state.CurrentValue = 0
	state.CurrentTurn = ""
	state.MainBet = 1
	for _, player := range state.Players {
		player.Reset()
	}
	state.Rolls = make([]models.Roll, 0)
}

func (g *Game) start(state *GameState) {
	state.Started = true
	state.StartedAt = time.Now()

	g.setNextPlayerRandom(state)

	log.Debug().Str("currentTurn", state.CurrentTurn).Msg("starting game")
}

func (g *Game) handleRoll(room interfaces.Room) error {
	state := room.State().(*GameState)
	player := g.GetCurrentPlayer(state)

	dice := dice.Roll()
	// Rule of 3, doesn't count
	if dice != 3 {
		state.CurrentValue += dice
	}
	state.Rolls = append(state.Rolls, models.Roll{
		Player: player.ToFormattedPlayer(),
		Dice:   dice,
		Total:  state.CurrentValue,
	})

	// check player death
	total := state.CurrentValue
	if total > 15 {
		player.Life = 0
		state.CurrentValue = 0
		// Deduct main bet from player balance
		player.Balance -= state.MainBet
		// Resolve any side bets involving the dead player
		g.resolveSideBets(state)
	}

	player.IsChoosing = false // rolling is allowed instead of choosing the next player

	room.SetState(state)
	g.broadcastGameEvent(room, "rolledDice", interfaces.M{
		"dice":   dice,
		"player": player.ToFormattedPlayer(),
		"total":  total,
	})

	return g.setNextPlayer(room, state)
}

/**
 * When a Player "draht owe", he can choose who starts next.
 * Only let the player choose next if:
 *  1. it's his turn
 *  2. He is choosing. Is set after he "drahs owe"
 *  3. Chosen Player is still alive. (prevent choosing of already lost players)
 */
func (g *Game) handleChooseNextPlayer(state *GameState, payload []byte) error {
	var nextPlayerData NextPlayerPayload
	if err := json.Unmarshal(payload, &nextPlayerData); err != nil {
		return errors.New("invalid nextPlayer format")
	}

	currentPlayer := g.GetCurrentPlayer(state)
	nextPlayer := state.Players[nextPlayerData.NextPlayerId]
	if nextPlayer == nil {
		return errors.New("next player is invalid")
	}

	if currentPlayer.IsChoosing && nextPlayer.Life > 0 {
		log.Info().Str("currentTurn", state.CurrentTurn).Str("nextPlayerId", nextPlayerData.NextPlayerId).Msg("choosing next player")
		currentPlayer.IsChoosing = false
		state.CurrentTurn = nextPlayerData.NextPlayerId
	}

	return nil
}

/**
 * The next-player algorithm.
 * Always chooses the next player in the array order. If last, start at first.
 *
 * Determines if the game is over, when no players are left alive.
 */
func (g *Game) setNextPlayer(room interfaces.Room, state *GameState) error {
	if len(state.PlayerOrder) == 0 {
		return errors.New("no players while trying to set next player")
	}

	// start of the game, nobodys turn
	// If no current turn is set, start with the first player
	if state.CurrentTurn == "" {
		state.CurrentTurn = state.PlayerOrder[0]
		return nil
	}

	// Find the current player's position in our ordered list
	currentIndex := -1
	for i, id := range state.PlayerOrder {
		if id == state.CurrentTurn {
			currentIndex = i
			break
		}
	}

	if currentIndex == -1 {
		return errors.New("could not find current player")
	}

	// Find the next alive player
	alivePlayers := g.GetPlayersAlive(state)

	if len(alivePlayers) == 0 {
		g.gameOver(room, "Nobody", state)
	} else if len(alivePlayers) == 1 {
		winner := alivePlayers[0]
		winner.Balance += state.MainBet * float64(len(state.Players)-1) // add winnings to the winner, -1 for their own bet
		g.gameOver(room, winner.Name, state)
	} else {
		// Find the next player who is still alive
		nextIndex := currentIndex
		for {
			nextIndex = (nextIndex + 1) % len(state.PlayerOrder)
			nextPlayerID := state.PlayerOrder[nextIndex]

			// Check if the player is alive
			if state.Players[nextPlayerID].Life > 0 {
				log.Info().Str("currentTurn", state.CurrentTurn).Str("nextPlayerID", nextPlayerID).Msg("setting next player")
				state.CurrentTurn = nextPlayerID
				break
			}

			// Failsafe - if we've checked all players and come back to the starting point
			if nextIndex == currentIndex {
				// This shouldn't happen if there are alive players
				return errors.New("Critical! Could not find next player")
			}
		}
	}

	return nil
}

// setNextPlayerRandom selects a random player to be the next player.
// Should only be used at the start when we have no other current player yet.
func (g *Game) setNextPlayerRandom(state *GameState) {
	if len(state.PlayerOrder) == 0 {
		log.Error().Msg("no players while trying to set next random player")
		return
	}
	randomIdx := utils.Random(0, len(state.PlayerOrder)-1)
	state.CurrentTurn = state.PlayerOrder[randomIdx]
}

func (g *Game) getSortedPlayerIDs(state *GameState) []string {
	// Create an ordered slice of player IDs
	playerIDs := make([]string, 0, len(state.Players))
	for id := range state.Players {
		playerIDs = append(playerIDs, id)
	}

	// Sort the player IDs to ensure a consistent order
	sort.Strings(playerIDs)

	return playerIDs
}

func (g *Game) gameOver(room interfaces.Room, winner string, state *GameState) {
	log.Info().Str("winner", winner).Msg("game over")
	state.Over = true
	state.FinishedAt = time.Now()

	g.broadcastGameEvent(room, "gameOver", interfaces.M{
		"winner": winner,
	})

	ctx, cancel := context.WithTimeout(state.Ctx, dbTimeout)
	defer cancel()
	if err := g.dbService.StoreGame(ctx, state.ToDBGame()); err != nil {
		log.Error().Err(err).Msg("failed to store finished game")
	}
	// restart after 5s
	room.After(5*time.Second, func() {
		g.reset(state)
		g.broadcastGameEvent(room, "gameInit", state.ToDTO())
		for _, player := range state.Players {
			if !player.awaySince.IsZero() {
				g.expectReturn(room, state, player)
			}
		}
	})
}

// SetStatsOnPlayer connects the player and sets the stats.
func (g *Game) SetStatsOnPlayer(clientId string, userId string, stats *models.PlayerStats, state *GameState) {
	log.Info().Str("clientId", clientId).Str("userId", userId).Msg("setting registered user data")

	player := g.GetPlayer(clientId, state)
	player.UserID = userId
	player.SetStats(stats)
}

func (g *Game) handleSetMainBet(client interfaces.Client, state *GameState, payload []byte) error {
	var mainBetData MainBetPayload
	if err := json.Unmarshal(payload, &mainBetData); err != nil {
		return errors.New("invalid main bet format")
	}

	if g.GetPlayer(client.ID(), state) == nil {
		return errors.New("client is not a player")
	}
	if state.Started {
		return errors.New("cannot change main bet after game has started")
	}

	if mainBetData.Amount <= 0 {
		return errors.New("main bet must be greater than 0")
	}
	if mainBetData.Amount > maxBet {
		return errBetTooHigh
	}

	log.Debug().Float64("amount", mainBetData.Amount).Msg("setting main bet")
	if mainBetData.Amount != state.MainBet {
		// The others were ready for a different bet
		for id, player := range state.Players {
			if id != client.ID() {
				player.IsReady = false
			}
		}
	}
	state.MainBet = mainBetData.Amount

	return nil
}

func (g *Game) handleReady(client interfaces.Client, state *GameState, payload []byte) error {
	var ready bool
	if err := json.Unmarshal(payload, &ready); err != nil {
		return errors.New("invalid ready format")
	}

	log.Debug().Str("clientID", client.ID()).Bool("ready", ready).Msg("player sends ready")

	player := g.GetPlayer(client.ID(), state)
	if player == nil {
		return errors.New("client is not a player")
	}
	// Stays started after the game is over, until the reset
	if state.Started {
		return errors.New("game already started")
	}
	player.IsReady = ready
	g.startIfReady(client.Room(), state)

	return nil
}

// startIfReady starts the game with the last missing "ready", or when the only one not ready is gone
func (g *Game) startIfReady(room interfaces.Room, state *GameState) {
	if len(state.Players) < minPlayers || !g.IsEveryoneReady(state) {
		return
	}
	g.start(state)
	g.broadcastGameEvent(room, "gameStarted", nil)
	// reset everyones ready state for UI purposes
	for _, p := range state.Players {
		p.IsReady = false
	}
	g.expectMove(room, state)
}

func (g *Game) handleLoseLife(room interfaces.Room, state *GameState) error {
	log.Debug().Str("clientID", state.CurrentTurn).Msg("player loses life")

	player := g.GetCurrentPlayer(state)
	// The last life can only be lost by rolling, which also settles the bets
	if player.Life <= 1 {
		return errors.New("can not lose the last life")
	}
	// The value is 0 after losing a life, so this also stops a player from losing another one while choosing
	if state.CurrentValue < minValueToLoseLife {
		return fmt.Errorf("can not lose a life below %d", minValueToLoseLife)
	}
	player.Life -= 1
	player.IsChoosing = true
	state.CurrentValue = 0

	g.broadcastGameEvent(room, "lostLife", interfaces.M{
		"player": player.ToFormattedPlayer(),
	})
	return nil
}

//	handleHandshake
//
// When a client loads the game page, they send a handshake event.
// We connect the Client back to the Player if it was one.
func (g *Game) handleHandshake(client interfaces.Client, state *GameState, payload []byte) error {
	p := g.GetPlayer(client.ID(), state)
	if p == nil {
		return errors.New("client is not a player")
	}

	var handshake HandshakePayload
	if err := json.Unmarshal(payload, &handshake); err != nil {
		return errors.New("invalid handshake format")
	}
	log.Debug().Str("clientId", client.ID()).Str("userId", handshake.UserID).Msg("handshake")
	if handshake.UserID != "" {
		ctx, cancel := context.WithTimeout(state.Ctx, dbTimeout)
		defer cancel()
		if userStats, err := g.dbService.GetUserStats(ctx, handshake.UserID); err == nil {
			g.SetStatsOnPlayer(client.ID(), handshake.UserID, userStats, state)
		} else {
			log.Error().Err(err).Msg("error getting user stats")
		}
	}
	p.IsConnected = true

	return nil
}

func (g *Game) handleProposeSideBet(client interfaces.Client, state *GameState, payload []byte) (*string, error) {
	var betPayload SidebetProposalPayload
	if err := json.Unmarshal(payload, &betPayload); err != nil {

		return nil, err
	}

	challengerId := client.ID()
	opponentID := betPayload.OpponentId
	amount := betPayload.Amount
	log.Debug().Str("challengerId", challengerId).Str("opponentId", opponentID).Float64("amount", amount).Msg("player proposes side bet")

	if state.Started == true {

		return nil, errors.New("can not propose bet. game already started")
	}
	if challengerId == opponentID {
		return nil, errors.New("player can not propose bet to oneself")
	}

	if amount <= 0 {
		return nil, errors.New("amount must be greater than 0")
	}
	if amount > maxBet {
		return nil, errBetTooHigh
	}

	state.mu.Lock()
	defer state.mu.Unlock()

	challenger, ok := state.Players[challengerId]
	if !ok {
		return nil, errors.New("challenger not found")
	}
	opponent, ok := state.Players[opponentID]
	if !ok {
		return nil, errors.New("opponent not found")
	}

	// Bets that are over are only kept until the next proposal
	state.SideBets = slices.DeleteFunc(state.SideBets, func(bet *models.SideBet) bool {
		over := bet.Status == models.BetStatusDeclined || bet.Status == models.BetStatusResolved
		return over || state.Players[bet.ChallengerID] == nil || state.Players[bet.OpponentID] == nil
	})
	open := 0
	for _, bet := range state.SideBets {
		if bet.ChallengerID == challengerId {
			open++
		}
	}
	if open >= maxOpenSideBets {
		return nil, fmt.Errorf("only %d open side bets are allowed", maxOpenSideBets)
	}

	bet := &models.SideBet{
		ID:             uuid.New().String(),
		ChallengerID:   challengerId,
		ChallengerName: challenger.Name,
		OpponentID:     opponentID,
		OpponentName:   opponent.Name,
		Amount:         amount,
		Status:         models.BetStatusPending,
	}

	state.SideBets = append(state.SideBets, bet)
	return &bet.ID, nil
}

func (g *Game) handleAcceptSideBet(client interfaces.Client, state *GameState, payload []byte) (*string, error) {
	return g.setSideBeStatus(client.ID(), state, models.BetStatusAccepted, payload)
}

func (g *Game) handleDeclineSideBet(client interfaces.Client, state *GameState, payload []byte) (*string, error) {
	return g.setSideBeStatus(client.ID(), state, models.BetStatusDeclined, payload)
}

func (g *Game) handleCancelSideBet(client interfaces.Client, state *GameState, payload []byte) (*string, error) {
	state.mu.Lock()
	defer state.mu.Unlock()

	sideBet, err := findPendingSideBet(state, payload)
	if err != nil {
		return nil, err
	}

	if sideBet.ChallengerID != client.ID() {
		return nil, errors.New("player can not cancel bets from other players")
	}

	newBets := make([]*models.SideBet, 0)
	for _, bet := range state.SideBets {
		if bet != sideBet {
			newBets = append(newBets, bet)
		}
	}

	state.SideBets = newBets

	return &sideBet.ID, nil
}

func (g *Game) setSideBeStatus(clientId string, state *GameState, status models.BetStatus, payload []byte) (*string, error) {
	state.mu.Lock()
	defer state.mu.Unlock()

	sideBet, err := findPendingSideBet(state, payload)
	if err != nil {
		return nil, err
	}

	if sideBet.OpponentID != clientId {
		return nil, errors.New("player can not manage bets from other players")
	}

	if status == models.BetStatusAccepted && !(isAlive(state, sideBet.ChallengerID) && isAlive(state, sideBet.OpponentID)) {
		return nil, errors.New("can not accept bet. both players must be alive")
	}

	log.Debug().Str("challenger", sideBet.ChallengerID).Str("opponentId", sideBet.OpponentID).Str("betId", sideBet.ID).Any("status", status).Float64("amount", sideBet.Amount).Msg("setting side bet status")
	sideBet.Status = status

	return &sideBet.ID, nil
}

// findPendingSideBet returns the bet named in the payload. All other bets are final for the players.
func findPendingSideBet(state *GameState, payload []byte) (*models.SideBet, error) {
	var betPayload SidebetIdPayload
	if err := json.Unmarshal(payload, &betPayload); err != nil {
		return nil, err
	}

	for _, bet := range state.SideBets {
		if bet.ID != betPayload.BetId {
			continue
		}
		if bet.Status != models.BetStatusPending {
			return nil, errors.New("side bet is not pending")
		}
		return bet, nil
	}
	return nil, errors.New("side bet not found")
}

// isAlive is false for players who left
func isAlive(state *GameState, id string) bool {
	player := state.Players[id]
	return player != nil && player.Life > 0
}

func (g *Game) resolveSideBets(state *GameState) {
	log.Debug().Msg("resolving all side bets")

	state.mu.Lock()
	defer state.mu.Unlock()

	// Iterate through all side bets
	for _, bet := range state.SideBets {
		// Only resolve accepted bets
		if bet.Status != models.BetStatusAccepted {
			continue
		}

		challenger := state.Players[bet.ChallengerID]
		opponent := state.Players[bet.OpponentID]
		// One side left before the game started
		if challenger == nil || opponent == nil {
			continue
		}

		// Check if challenger lost (life = 0)
		if challenger.Life == 0 {
			// Opponent wins, transfer bet amount
			challenger.Balance -= bet.Amount
			opponent.Balance += bet.Amount
			bet.Status = models.BetStatusResolved
			log.Debug().
				Str("winner", opponent.Name).
				Str("loser", challenger.Name).
				Float64("amount", bet.Amount).
				Msg("side bet resolved - challenger lost")
			continue
		}

		// Check if opponent lost (life = 0)
		if opponent.Life == 0 {
			// Challenger wins, transfer bet amount
			opponent.Balance -= bet.Amount
			challenger.Balance += bet.Amount
			bet.Status = models.BetStatusResolved
			log.Debug().
				Str("winner", challenger.Name).
				Str("loser", opponent.Name).
				Float64("amount", bet.Amount).
				Msg("side bet resolved - opponent lost")
			continue
		}

		// If both players are still alive, don't resolve the bet yet
	}
}

func (g *Game) ValidateZeroSum(state *GameState) bool {
	players := state.Players
	total := 0.0
	for _, player := range players {
		total += player.Balance
	}
	// Should always be 0
	return testicles.FloatEquals(total, 0.0)
}

func mapPlayersToArray(players map[string]*Player, playerOrder []string) []*Player {
	result := make([]*Player, 0, len(players))
	for _, id := range playerOrder {
		if player, exists := players[id]; exists {
			result = append(result, player)
		} else {
			log.Error().Str("id", id).Strs("order", playerOrder).Msg("player not found in player order")
		}
	}
	return result
}

func mapPlayersToFormattedPlayers(players []*Player) []*models.FormattedPlayer {
	dbPlayers := make([]*models.FormattedPlayer, 0, len(players))
	for _, player := range players {
		dbPlayers = append(dbPlayers, player.ToFormattedPlayer())
	}

	return dbPlayers
}
