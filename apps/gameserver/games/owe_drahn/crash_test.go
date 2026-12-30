package owe_drahn

import (
	"testing"

	"gameserver/games/owe_drahn/database"
	"gameserver/games/owe_drahn/models"
	"gameserver/internal/interfaces"
	"gameserver/internal/testicles"
)

// These handlers are called directly, because a room would hide the panics they used to cause.

func setup(t *testing.T, players int) (*Game, *testicles.TestHelper, []string, *GameState, interfaces.Room) {
	t.Helper()
	th := testicles.NewTestHelper(t)
	g := NewGame(&database.DatabaseServiceMock{})
	th.RegisterGame(g)
	ids := th.SetupGameRoom("owedrahn", players)
	room, err := th.GetRoom()
	if err != nil {
		t.Fatal(err)
	}
	return g, th, ids, room.State().(*GameState), room
}

func TestSinglePlayerCanNotStart(t *testing.T) {
	g, th, ids, state, room := setup(t, 2)
	g.RemovePlayer(ids[1], room)
	if err := g.HandleMessage(th.Clients[ids[0]], room, "ready", []byte("true")); err != nil {
		t.Fatal(err)
	}
	if state.Started {
		t.Error("game started with a single player")
	}
}

func TestSpectatorCanNotReady(t *testing.T) {
	g, th, _, _, room := setup(t, 2)
	spectator := th.CreateClient("spectator")
	if err := g.HandleMessage(spectator, room, "ready", []byte("true")); err == nil {
		t.Error("expected an error for a client that is not a player")
	}
}

func TestLastPlayersDead(t *testing.T) {
	g, _, ids, state, room := setup(t, 2)
	g.start(state)
	state.CurrentTurn = ids[0]
	for _, p := range state.Players {
		p.Life = 0
	}
	if err := g.setNextPlayer(room, state); err != nil {
		t.Fatal(err)
	}
	if !state.Over {
		t.Error("game should be over when nobody is alive")
	}
}

func TestSideBetWithPlayerWhoLeft(t *testing.T) {
	g, _, ids, state, _ := setup(t, 2)
	state.SideBets = []*models.SideBet{{ID: "bet", ChallengerID: "gone", OpponentID: ids[0], Amount: 5, Status: models.BetStatusAccepted}}
	state.Players[ids[0]].Life = 0
	g.resolveSideBets(state)
	if state.Players[ids[0]].Balance != 0 {
		t.Error("a bet with a missing player should not be paid out")
	}
}
