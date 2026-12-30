package dicegame

import (
	"gameserver/internal/client"
	"gameserver/internal/game"
	"gameserver/internal/interfaces"
	"gameserver/internal/room"
	"testing"
	"testing/synctest"
	"time"
)

func (tb *table) drop(p *client.ClientMock) {
	tb.room.Leave(p)
	tb.room.Run(func() error {
		tb.game.OnClientDisconnect(p, tb.room)
		return nil
	})
}

func (tb *table) leave(p *client.ClientMock) {
	tb.room.Run(func() error {
		tb.game.OnClientLeave(p, tb.room)
		return nil
	})
	tb.room.Leave(p)
}

func (tb *table) comeBack(old *client.ClientMock) *client.ClientMock {
	tb.t.Helper()
	back := client.NewClientMock(old.ID() + "'")
	if err := tb.room.Run(func() error {
		if err := tb.room.Join(back); err != nil {
			return err
		}
		return tb.game.OnClientReconnect(back, tb.room, old.ID())
	}); err != nil {
		tb.t.Fatal(err)
	}
	return back
}

func (tb *table) wait(d time.Duration) {
	time.Sleep(d)
	synctest.Wait()
}

func (tb *table) expectTurn(when string, want *client.ClientMock) {
	tb.t.Helper()
	if got := tb.snapshot().CurrentTurn; got != want.ID() {
		tb.t.Fatalf("%s: turn of %q, want %q", when, got, want.ID())
	}
}

// expectNoPoints checks that the turn of a player ended without saving anything
func (tb *table) expectNoPoints(p *client.ClientMock) {
	tb.t.Helper()
	if player := tb.snapshot().Players[p.ID()]; player.Score != 0 || player.RoundScore != 0 || player.TurnScore != 0 {
		tb.t.Errorf("%s kept points: %+v", p.ID(), *player)
	}
}

func onTable(t *testing.T, name, rolls string, test func(t *testing.T, tb *table)) {
	t.Run(name, func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) { test(t, newTable(t, rolls)) })
	})
}

func TestTurnOfAnAbsentPlayer(t *testing.T) {
	onTable(t, "ends after the grace time without points", "1,1,2,3,4,6, 1,2,2,3,4", func(t *testing.T, tb *table) {
		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, false, 0)
		tb.mustSend(tb.p1, "roll", nil)
		tb.mustSend(tb.p1, "select", interfaces.M{"diceIndex": 0})
		tb.drop(tb.p1)
		tb.p2.ClearMessages()
		tb.wait(tb.game.AwayTime - time.Second)
		tb.expectTurn("during the grace time", tb.p1)
		tb.wait(time.Second)
		tb.expectTurn("after the grace time", tb.p2)
		tb.expectNoPoints(tb.p1)
		if got := tb.countMessages(tb.p2, "game_state"); got != 1 {
			t.Errorf("the other player got %d updates, want 1", got)
		}
		tb.mustSend(tb.p2, "roll", nil)
	})
	onTable(t, "goes on when they are back in time", "1,1,2,3,4,6", func(t *testing.T, tb *table) {
		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, false, 0)
		tb.drop(tb.p1)
		tb.wait(tb.game.AwayTime - time.Second)
		back := tb.comeBack(tb.p1)
		tb.wait(time.Hour)
		tb.expectTurn("after coming back", back)
		if got := tb.snapshot().Players[back.ID()].RoundScore; got != 100 {
			t.Errorf("round score %d, want 100", got)
		}
	})
	onTable(t, "is skipped until they are back", "1,2,2,3,4,6, 1,2,2,3,4,6, 1,2,2,3,4,6", func(t *testing.T, tb *table) {
		tb.drop(tb.p1)
		tb.wait(tb.game.AwayTime)
		for range 2 {
			tb.mustSend(tb.p2, "roll", nil)
			tb.setAside(tb.p2, true, 0)
			tb.expectTurn("after a turn of the other player", tb.p2)
		}
		back := tb.comeBack(tb.p1)
		tb.expectTurn("right after coming back", tb.p2)
		tb.mustSend(tb.p2, "roll", nil)
		tb.setAside(tb.p2, true, 0)
		tb.expectTurn("after the next turn", back)
		tb.wait(time.Hour)
		tb.expectTurn("later", back)
	})
	onTable(t, "waits for the rest of the grace time", "1,2,2,3,4,6, 1,2,2,3,4,6", func(t *testing.T, tb *table) {
		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, true, 0)
		tb.drop(tb.p1)
		tb.wait(tb.game.AwayTime / 2)
		tb.mustSend(tb.p2, "roll", nil)
		tb.setAside(tb.p2, true, 0)
		tb.expectTurn("during the grace time", tb.p1)
		tb.wait(tb.game.AwayTime / 2)
		tb.expectTurn("after the grace time", tb.p2)
	})
	onTable(t, "waits while nobody is there", "", func(t *testing.T, tb *table) {
		tb.drop(tb.p1)
		tb.drop(tb.p2)
		tb.wait(3 * tb.game.AwayTime)
		tb.expectTurn("while everyone is gone", tb.p1)
		back := tb.comeBack(tb.p2)
		tb.wait(tb.game.AwayTime)
		tb.expectTurn("after one came back", back)
		tb.drop(back)
		tb.wait(time.Minute)
		if !tb.room.IsClosed() {
			t.Error("the room is still open")
		}
		// synctest fails if anything still runs
	})
}

func TestLeavingEndsTheTurnWithoutPoints(t *testing.T) {
	onTable(t, "", "1,1,2,3,4,6, 1,2,2,3,4,6", func(t *testing.T, tb *table) {
		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, false, 0)
		tb.p2.ClearMessages()
		tb.leave(tb.p1)
		tb.expectTurn("right away", tb.p2)
		tb.expectNoPoints(tb.p1)
		if got := tb.countMessages(tb.p2, "game_state"); got != 1 {
			t.Errorf("the other player got %d updates, want 1", got)
		}
		tb.mustSend(tb.p2, "roll", nil)
		tb.setAside(tb.p2, true, 0)
		tb.expectTurn("after the turn of the other player", tb.p2)
	})
}

func TestJoiningAgainAfterLeaving(t *testing.T) {
	onTable(t, "gets the turns again", "1,2,2,3,4,6, 1,2,2,3,4,6", func(t *testing.T, tb *table) {
		tb.leave(tb.p1)
		tb.expectTurn("after leaving", tb.p2)
		if err := tb.room.Join(tb.p1); err != nil {
			t.Fatal(err)
		}
		tb.room.Run(func() error {
			tb.game.OnClientJoin(tb.p1, tb.room, interfaces.CreateRoomOptions{PlayerName: "again"})
			return nil
		})
		tb.mustSend(tb.p2, "roll", nil)
		tb.setAside(tb.p2, true, 0)
		tb.expectTurn("after the turn of the other player", tb.p1)
		tb.wait(time.Hour)
		tb.expectTurn("later", tb.p1)
		tb.mustSend(tb.p1, "roll", nil)
	})
}

func TestGameWaitsWhileOnlySomebodyWatches(t *testing.T) {
	onTable(t, "", "", func(t *testing.T, tb *table) {
		watcher := client.NewClientMock("watcher")
		if err := tb.room.Join(watcher); err != nil {
			t.Fatal(err)
		}
		tb.drop(tb.p1)
		tb.drop(tb.p2)
		watcher.ClearMessages()
		tb.wait(time.Hour)
		tb.expectTurn("while both players are gone", tb.p1)
		if got := tb.countMessages(watcher, "game_state"); got != 0 {
			t.Errorf("the watcher got %d updates, want none", got)
		}
		back := tb.comeBack(tb.p2)
		tb.wait(tb.game.AwayTime)
		tb.expectTurn("after one came back", back)
	})
}

func TestLeavingBeforeTheStartFreesTheSeat(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		registry := game.NewRegistry()
		registry.RegisterGame(NewDiceGame())
		r := room.NewRoom(nil, "dicegame", nil)
		registry.InitializeRoom(t.Context(), r, nil)
		join := func(id string) *client.ClientMock {
			c := client.NewClientMock(id)
			if err := registry.HandleClientJoin(c, r, interfaces.CreateRoomOptions{PlayerName: id}); err != nil {
				t.Fatal(err)
			}
			return c
		}
		gone := join("gone")
		registry.HandleClientLeave(gone, r)
		r.Leave(gone)

		for i, id := range []string{"p1", "p2"} {
			join(id)
			state := r.State().(*GameState)
			if len(state.Players) != i+1 || state.Started != (i == 1) {
				t.Fatalf("%d players, started %t after %s joined", len(state.Players), state.Started, id)
			}
		}
	})
}

func TestAbsenceAndBusts(t *testing.T) {
	onTable(t, "dropping after a bust ends the turn once", "2,2,3,3,4,6, 1,2,2,3,4,6", func(t *testing.T, tb *table) {
		tb.mustSend(tb.p1, "roll", nil)
		tb.drop(tb.p1)
		tb.wait(tb.game.BustDelay)
		tb.expectTurn("after the bust", tb.p2)
		tb.mustSend(tb.p2, "roll", nil)
		tb.wait(time.Hour)
		tb.expectTurn("later", tb.p2)
		if len(tb.snapshot().Dice) == 0 || tb.snapshot().Dice[0] == 0 {
			t.Error("the roll of the other player is gone")
		}
	})
	onTable(t, "a bust next to an absent player starts a new turn", "2,2,3,3,4,6, 1,2,2,3,4,6", func(t *testing.T, tb *table) {
		tb.leave(tb.p1)
		tb.mustSend(tb.p2, "roll", nil)
		tb.wait(tb.game.BustDelay)
		tb.expectTurn("after the bust", tb.p2)
		tb.mustSend(tb.p2, "roll", nil)
	})
}

// botTable seats a human and a bot, and somebody who watches if wanted
func botTable(t *testing.T, watched bool) (*DiceGame, *game.Registry, *room.GameRoom, *client.ClientMock) {
	t.Helper()
	diceGame := NewDiceGame()
	registry := game.NewRegistry()
	registry.RegisterGame(diceGame)
	r := room.NewRoom(nil, "dicegame", nil)
	registry.InitializeRoom(t.Context(), r, nil)
	human := client.NewClientMock("human")
	if err := registry.HandleClientJoin(human, r, interfaces.CreateRoomOptions{PlayerName: "human"}); err != nil {
		t.Fatal(err)
	}
	if err := registry.HandleAddBot(human, r); err != nil {
		t.Fatal(err)
	}
	if watched {
		if err := registry.HandleClientJoin(client.NewClientMock("watcher"), r, interfaces.CreateRoomOptions{}); err != nil {
			t.Fatal(err)
		}
	}
	return diceGame, registry, r, human
}

// The bot has all turns to itself, also the one after its own bust
func TestBotPlaysOnNextToAnAbsentPlayer(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		_, registry, r, human := botTable(t, true)
		registry.HandleClientLeave(human, r)
		r.Leave(human)
		for start := time.Now(); ; {
			time.Sleep(time.Minute)
			synctest.Wait()
			winner := ""
			r.Run(func() error {
				winner = r.State().(*GameState).Winner
				return nil
			})
			if winner != "" {
				return
			}
			if time.Since(start) > 24*time.Hour {
				t.Fatalf("the bot is stuck: %+v", *r.State().(*GameState))
			}
		}
	})
}

func TestBotWaitsForItsOnlyOpponent(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		diceGame, registry, r, human := botTable(t, false)
		state := r.State().(*GameState)
		r.Run(func() error {
			state.CurrentTurn = human.ID()
			return nil
		})
		r.Leave(human)
		registry.HandleClientDisconnect(human, r)
		time.Sleep(3 * diceGame.AwayTime)
		synctest.Wait()
		r.Run(func() error {
			if state.CurrentTurn != human.ID() {
				t.Errorf("turn of %q, want the human", state.CurrentTurn)
			}
			return nil
		})
		time.Sleep(time.Minute)
		if !r.IsClosed() {
			t.Error("the room is still open")
		}
		synctest.Wait()
	})
}
