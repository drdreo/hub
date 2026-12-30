package dicegame

import (
	"errors"
	"gameserver/internal/client"
	"gameserver/internal/interfaces"
	"reflect"
	"testing"
	"testing/synctest"
)

// play runs a test on a new table with these rolls
func play(t *testing.T, name, rolls string, test func(t *testing.T, tb *table)) {
	t.Run(name, func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) { test(t, newTable(t, rolls)) })
	})
}

// assertMoveRefused checks that a move fails and does not change the game
func (tb *table) assertMoveRefused(p *client.ClientMock, msgType string, data any, want error) {
	tb.t.Helper()
	before := tb.snapshot()
	if err := tb.send(p, msgType, data); !errors.Is(err, want) {
		tb.t.Errorf("%s %v: got error %v, want %v", msgType, data, err, want)
	}
	if after := tb.snapshot(); !reflect.DeepEqual(after, before) {
		tb.t.Errorf("%s %v changed the game\nfrom %+v\nto   %+v", msgType, data, before, after)
	}
}

// assertNewTurn checks that the turn of p starts with six dice and nothing from the turn before
func (tb *table) assertNewTurn(p *client.ClientMock) {
	tb.t.Helper()
	state := tb.snapshot()
	if state.CurrentTurn != p.ID() {
		tb.t.Fatalf("turn of %q, want %q", state.CurrentTurn, p.ID())
	}
	if !reflect.DeepEqual(state.Dice, make([]int, MAX_DICE)) || len(state.SetAside) != 0 || len(state.SelectedDice) != 0 {
		tb.t.Errorf("the turn starts with dice %v, set aside %v, selected %v", state.Dice, state.SetAside, state.SelectedDice)
	}
	for id, player := range state.Players {
		if player.RoundScore != 0 || player.TurnScore != 0 {
			tb.t.Errorf("%s still has unsaved points: %+v", id, *player)
		}
	}
}

func (tb *table) assertScores(p1, p2 int) {
	tb.t.Helper()
	players := tb.snapshot().Players
	if players["p1"].Score != p1 || players["p2"].Score != p2 {
		tb.t.Errorf("scores %d and %d, want %d and %d", players["p1"].Score, players["p2"].Score, p1, p2)
	}
}

func TestPointsAddUpOverTurns(t *testing.T) {
	play(t, "", "1,2,2,3,4,6, 5,2,2,3,4, 1,1,2,3,4,6, 5,2,2,3,4,6", func(t *testing.T, tb *table) {
		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, false, 0)
		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, true, 4) // rolled dice are sorted
		tb.assertNewTurn(tb.p2)
		tb.assertScores(150, 0)

		tb.mustSend(tb.p2, "roll", nil)
		tb.setAside(tb.p2, true, 0, 1)
		tb.assertNewTurn(tb.p1)
		tb.assertScores(150, 200)

		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, true, 4)
		tb.assertNewTurn(tb.p2)
		tb.assertScores(200, 200)
	})
}

func TestSelecting(t *testing.T) {
	play(t, "shows the points", "1,2,2,3,4,5", func(t *testing.T, tb *table) {
		tb.mustSend(tb.p1, "roll", nil)
		for _, step := range []struct{ index, points int }{{0, 100}, {5, 150}, {0, 50}, {5, 0}} {
			tb.mustSend(tb.p1, "select", interfaces.M{"diceIndex": step.index})
			if got := tb.snapshot().Players["p1"].TurnScore; got != step.points {
				t.Errorf("after selecting die %d: %d points, want %d", step.index, got, step.points)
			}
		}
	})
	play(t, "a die again deselects it", "1,2,2,3,4,6", func(t *testing.T, tb *table) {
		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, true, 0, 0, 0)
		tb.assertScores(100, 0)
	})
	play(t, "needs an existing die", "1,2,2,3,4,6", func(t *testing.T, tb *table) {
		tb.mustSend(tb.p1, "roll", nil)
		for _, index := range []int{-1, MAX_DICE, 100} {
			tb.assertMoveRefused(tb.p1, "select", interfaces.M{"diceIndex": index}, ErrSelectInvalid)
		}
		tb.assertMoveRefused(tb.p1, "select", interfaces.M{"diceIndex": []int{0}}, ErrSelectPayloadInvalid)
	})
}

func TestSettingAside(t *testing.T) {
	play(t, "needs only scoring dice", "1,2,2,3,4,6", func(t *testing.T, tb *table) {
		tb.mustSend(tb.p1, "roll", nil)
		tb.mustSend(tb.p1, "select", interfaces.M{"diceIndex": 0})
		tb.mustSend(tb.p1, "select", interfaces.M{"diceIndex": 1})
		tb.assertMoveRefused(tb.p1, "set_aside", interfaces.M{"endTurn": false}, ErrSetAsideInvalid)
		tb.assertMoveRefused(tb.p1, "set_aside", interfaces.M{"endTurn": true}, ErrSetAsideInvalid)
	})
	play(t, "needs a selection", "1,2,2,3,4,6", func(t *testing.T, tb *table) {
		tb.mustSend(tb.p1, "roll", nil)
		tb.assertMoveRefused(tb.p1, "set_aside", interfaces.M{"endTurn": false}, ErrSetAsideInvalid)
	})
	play(t, "leaves the other dice", "1,1,1,2,3,4", func(t *testing.T, tb *table) {
		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, false, 0, 1, 2)
		if state := tb.snapshot(); len(state.Dice) != 3 || !reflect.DeepEqual(state.SetAside, []int{1, 1, 1}) {
			t.Errorf("dice %v, set aside %v, want three of each", state.Dice, state.SetAside)
		}
	})
	play(t, "all dice gives six fresh ones", "1,2,3,4,5,6", func(t *testing.T, tb *table) {
		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, false, 0, 1, 2, 3, 4, 5)
		state := tb.snapshot()
		if len(state.Dice) != MAX_DICE || len(state.SetAside) != 0 {
			t.Errorf("dice %v, set aside %v, want six fresh dice", state.Dice, state.SetAside)
		}
		if state.CurrentTurn != "p1" || state.Players["p1"].RoundScore != 1500 {
			t.Errorf("turn of %q with %d points, want p1 with 1500", state.CurrentTurn, state.Players["p1"].RoundScore)
		}
	})
}

func TestEndTurn(t *testing.T) {
	play(t, "banks what is set aside", "1,2,2,3,4,6, 5,2,2,3,4", func(t *testing.T, tb *table) {
		tb.assertMoveRefused(tb.p1, "end_turn", nil, ErrNothingToBank)
		tb.mustSend(tb.p1, "roll", nil)
		tb.assertMoveRefused(tb.p1, "end_turn", nil, ErrNothingToBank)
		tb.setAside(tb.p1, false, 0)
		tb.mustSend(tb.p1, "roll", nil)
		tb.assertMoveRefused(tb.p1, "end_turn", nil, ErrNothingToBank) // a die of this roll is needed too
		tb.setAside(tb.p1, false, 4)
		tb.mustSend(tb.p1, "end_turn", nil)
		tb.assertScores(150, 0)
		tb.assertNewTurn(tb.p2)
	})
	play(t, "gives the next turn to the same player while the other is away", "1,2,2,3,4,6, 1,2,2,3,4,6", func(t *testing.T, tb *table) {
		tb.leave(tb.p2)
		for turn := 1; turn <= 2; turn++ {
			tb.mustSend(tb.p1, "roll", nil)
			tb.setAside(tb.p1, false, 0)
			tb.mustSend(tb.p1, "end_turn", nil)
			tb.assertScores(turn*100, 0)
			tb.assertNewTurn(tb.p1)
		}
	})
	play(t, "can win", "1,2,3,4,5,6, 1,2,3,4,5,6", func(t *testing.T, tb *table) {
		tb.room.State().(*GameState).Players["p1"].Name = "Ann"
		for range 2 {
			tb.mustSend(tb.p1, "roll", nil)
			tb.setAside(tb.p1, false, 0, 1, 2, 3, 4, 5)
		}
		if winner := tb.snapshot().Winner; winner != "" {
			t.Fatalf("%q won before the points were banked", winner)
		}
		tb.mustSend(tb.p1, "end_turn", nil)
		if winner := tb.snapshot().Winner; winner != "Ann" {
			t.Errorf("winner %q with 3000 points, want Ann", winner)
		}
	})
}

func TestOnlyTwoPlayers(t *testing.T) {
	play(t, "", "", func(t *testing.T, tb *table) {
		before := tb.snapshot()
		third := client.NewClientMock("p3")
		tb.game.OnClientJoin(third, tb.room, interfaces.CreateRoomOptions{PlayerName: "p3"})
		if got := tb.countMessages(third, "error"); got != 1 {
			t.Errorf("the third player got %d errors, want 1", got)
		}
		if _, _, err := tb.game.OnBotAdd(tb.p1, tb.room, nil); err == nil {
			t.Error("a bot joined the running game")
		}
		if after := tb.snapshot(); !reflect.DeepEqual(after, before) {
			t.Errorf("the game changed\nfrom %+v\nto   %+v", before, after)
		}
	})
}

func TestReconnectKeepsTheScore(t *testing.T) {
	reconnect := func(tb *table, id string) error {
		return tb.room.Run(func() error {
			return tb.game.OnClientReconnect(client.NewClientMock(id), tb.room, "p1")
		})
	}
	play(t, "during the game", "1,2,2,3,4,6", func(t *testing.T, tb *table) {
		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, true, 0)
		if err := reconnect(tb, "back"); err != nil {
			t.Fatal(err)
		}
		if player := tb.snapshot().Players["back"]; player == nil || player.Score != 100 {
			t.Errorf("came back as %+v, want 100 points", player)
		}
	})
	play(t, "but not after the game", "1,2,2,3,4,6", func(t *testing.T, tb *table) {
		tb.room.State().(*GameState).TargetScore = 100
		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, true, 0)
		if err := reconnect(tb, "back"); err == nil {
			t.Error("came back to a finished game")
		}
	})
}
