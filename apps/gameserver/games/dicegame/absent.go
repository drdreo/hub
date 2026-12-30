package dicegame

import (
	"time"

	"gameserver/internal/interfaces"

	"github.com/rs/zerolog/log"
)

// OnClientDisconnect keeps the seat of a player who lost the connection
func (g *DiceGame) OnClientDisconnect(client interfaces.Client, room interfaces.Room) {
	state := room.State().(*GameState)
	player, exists := state.Players[client.ID()]
	if !exists {
		return // somebody who watches, or the seat already belongs to a new connection
	}
	player.awaySince = time.Now()
	if state.CurrentTurn == player.ID {
		g.expectMove(room, state)
	}
}

// expectMove has to be called whenever the turn changes, the current player goes, or any player comes back.
// It ends the turn of a player who stays absent, and replaces the previous call.
func (g *DiceGame) expectMove(room interfaces.Room, state *GameState) {
	state.turnTimer++
	player := state.Players[state.CurrentTurn]
	// after a bust the turn already ends on its own
	if player == nil || player.awaySince.IsZero() || state.Busted || everybodyAway(state) {
		return
	}
	wait := g.AwayTime - time.Since(player.awaySince)
	if wait <= 0 {
		wait = g.AwayTime
	}
	timer := state.turnTimer
	room.After(wait, func() {
		switch {
		case timer != state.turnTimer || everybodyAway(state):
		case !hasHumans(room):
			g.expectMove(room, state) // nobody waits for the turn. Ends when the room closes.
		default:
			log.Info().Str("clientId", player.ID).Msg("ending the turn of an absent player")
			g.forfeitTurn(room, state)
		}
	})
}

// forfeitTurn ends the turn without saving its points
func (g *DiceGame) forfeitTurn(room interfaces.Room, state *GameState) {
	player := state.Players[state.CurrentTurn]
	player.TurnScore = 0
	player.RoundScore = 0
	g.handleEndTurn(room)
	broadcastGameState(room)
}

// skips reports if a player does not get the turn. While nobody is there, a bot does not play on alone.
func (g *DiceGame) skips(room interfaces.Room, player *Player) bool {
	absent := player.left || !player.awaySince.IsZero() && time.Since(player.awaySince) >= g.AwayTime
	return absent && hasHumans(room)
}

// everybodyAway reports if the game can not go on, also if somebody watches. The first player who is back
// starts the timer again.
func everybodyAway(state *GameState) bool {
	for _, player := range state.Players {
		if player.awaySince.IsZero() {
			return false
		}
	}
	return true
}

func hasHumans(room interfaces.Room) bool {
	for _, client := range room.Clients() {
		if !client.IsBot() {
			return true
		}
	}
	return false
}
