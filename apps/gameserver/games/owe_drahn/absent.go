package owe_drahn

import (
	"time"

	"gameserver/internal/interfaces"

	"github.com/rs/zerolog/log"
)

const (
	// awayTime is how long a turn waits for a player who lost the connection
	awayTime = 6 * time.Second
	// playDelay is the pause before other moves of the server, so that the clients can show the previous one
	playDelay = 2500 * time.Millisecond
	// lobbyGrace is how long a lost connection keeps its seat while no game is running
	lobbyGrace = 20 * time.Second
)

// OnClientDisconnect keeps the seat of a player who lost the connection
func (g *Game) OnClientDisconnect(client interfaces.Client, room interfaces.Room) {
	state := room.State().(*GameState)
	player := g.GetPlayer(client.ID(), state)
	if player == nil {
		return // a spectator, or the seat already belongs to a new connection
	}
	g.setAbsent(room, state, player)
	g.broadcastGameState(room)
}

func (g *Game) setAbsent(room interfaces.Room, state *GameState, player *Player) {
	player.IsConnected = false
	player.awaySince = time.Now()
	if !state.Started {
		g.expectReturn(room, state, player)
	} else if state.CurrentTurn == player.ID {
		g.expectMove(room, state)
	}
}

// expectReturn removes a player from the waiting room who is not back in time. The time starts with this call.
func (g *Game) expectReturn(room interfaces.Room, state *GameState, player *Player) {
	since := time.Now()
	player.awaySince = since
	wait := lobbyGrace
	if player.left {
		wait = 0
	}
	room.After(wait, func() {
		if state.Started || player.awaySince != since || state.Players[player.ID] != player {
			return
		}
		g.RemovePlayer(player.ID, room)
		g.startIfReady(room, state)
		g.broadcastGameState(room)
	})
}

// expectMove has to be called whenever the turn changes, or the current player goes or comes back.
// It makes sure that somebody moves, also if the current player is absent.
func (g *Game) expectMove(room interfaces.Room, state *GameState) {
	wait := g.AwayTime
	if player := g.GetCurrentPlayer(state); player != nil && player.left {
		wait = g.PlayDelay
	}
	g.playAfter(room, state, wait)
}

// playAfter makes the next move for the current player if they are absent. It replaces the previous call.
func (g *Game) playAfter(room interfaces.Room, state *GameState, wait time.Duration) {
	state.turnTimer++
	player := g.GetCurrentPlayer(state)
	if !state.Started || state.Over || player == nil || player.awaySince.IsZero() {
		return
	}
	timer := state.turnTimer
	room.After(wait, func() {
		switch {
		case timer != state.turnTimer:
		case len(room.Clients()) == 0:
			g.playAfter(room, state, wait) // nobody waits for the move. Ends when the room closes.
		default:
			g.play(room, state, player)
		}
	})
}

// play makes one move for the current player. It decides like the bots in games/owe_drahn_2: from a certain value
// on it gives up a life instead of rolling, and then chooses the player with the most lives.
func (g *Game) play(room interfaces.Room, state *GameState, player *Player) {
	log.Info().Str("clientID", player.ID).Msg("playing for an absent player")
	tooRisky := 12
	if player.Life <= 2 {
		tooRisky++
	}

	var err error
	switch {
	case player.IsChoosing:
		player.IsChoosing = false
		state.CurrentTurn = strongestOpponent(state, player)
	case player.Life > 1 && state.CurrentValue >= tooRisky:
		err = g.handleLoseLife(room, state)
	default:
		err = g.handleRoll(room)
	}
	if err != nil {
		log.Error().Err(err).Msg("failed to play for an absent player")
	}

	if player.IsChoosing {
		g.playAfter(room, state, g.PlayDelay) // the turn goes on, and its grace time is over
	} else {
		g.expectMove(room, state)
	}
	g.broadcastGameState(room)
}

func strongestOpponent(state *GameState, player *Player) string {
	strongest := player
	for _, id := range state.PlayerOrder {
		other := state.Players[id]
		if other != player && (strongest == player || other.Life > strongest.Life) {
			strongest = other
		}
	}
	return strongest.ID
}
