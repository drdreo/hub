package dicegame

import (
	"encoding/json"
	"errors"
	"gameserver/internal/client"
	"gameserver/internal/dice"
	"gameserver/internal/game"
	"gameserver/internal/interfaces"
	"gameserver/internal/room"
	"reflect"
	"testing"
	"testing/synctest"
	"time"
)

// table is a started game of two players in which p1 has the first turn.
// Use it in a synctest bubble, there the delays pass immediately.
type table struct {
	t      *testing.T
	game   *DiceGame
	room   *room.GameRoom
	p1, p2 *client.ClientMock
}

func newTable(t *testing.T, rolls string) *table {
	t.Helper()
	if err := dice.Script(rolls); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { dice.Script("") })

	tb := &table{
		t:    t,
		game: NewDiceGame(),
		room: room.NewRoom(nil, "dicegame", nil),
		p1:   client.NewClientMock("p1"),
		p2:   client.NewClientMock("p2"),
	}
	tb.game.InitializeRoom(t.Context(), tb.room, nil)
	for _, p := range []*client.ClientMock{tb.p1, tb.p2} {
		if err := tb.room.Join(p); err != nil {
			t.Fatal(err)
		}
		tb.game.OnClientJoin(p, tb.room, interfaces.CreateRoomOptions{PlayerName: p.ID()})
	}
	tb.room.State().(*GameState).CurrentTurn = tb.p1.ID()
	return tb
}

func (tb *table) send(p *client.ClientMock, msgType string, data any) error {
	payload, _ := json.Marshal(data)
	return tb.room.Run(func() error { return tb.game.HandleMessage(p, tb.room, msgType, payload) })
}

func (tb *table) mustSend(p *client.ClientMock, msgType string, data any) {
	tb.t.Helper()
	if err := tb.send(p, msgType, data); err != nil {
		tb.t.Fatalf("%s %s %v: %v", p.ID(), msgType, data, err)
	}
}

// setAside selects the dice with these indexes and sets them aside
func (tb *table) setAside(p *client.ClientMock, endTurn bool, indexes ...int) {
	tb.t.Helper()
	for _, index := range indexes {
		tb.mustSend(p, "select", interfaces.M{"diceIndex": index})
	}
	tb.mustSend(p, "set_aside", interfaces.M{"endTurn": endTurn})
}

// assertRefused checks that p can not make any move and that trying does not change the game
func (tb *table) assertRefused(p *client.ClientMock, want error) {
	tb.t.Helper()
	before := tb.snapshot()
	for _, move := range []struct {
		msgType string
		data    any
	}{
		{"roll", nil},
		{"select", interfaces.M{"diceIndex": 0}},
		{"set_aside", interfaces.M{"endTurn": false}},
		{"set_aside", interfaces.M{"endTurn": true}},
		{"end_turn", nil},
	} {
		if err := tb.send(p, move.msgType, move.data); !errors.Is(err, want) {
			tb.t.Errorf("%s %s %v: got error %v, want %v", p.ID(), move.msgType, move.data, err, want)
		}
	}
	if after := tb.snapshot(); !reflect.DeepEqual(after, before) {
		tb.t.Errorf("refused moves changed the game\nfrom %+v\nto   %+v", before, after)
	}
}

// snapshot returns a copy of the state, because delayed events change the original
func (tb *table) snapshot() (state GameState) {
	tb.room.Run(func() error {
		data, err := json.Marshal(tb.room.State())
		if err != nil {
			return err
		}
		return json.Unmarshal(data, &state)
	})
	return state
}

func (tb *table) countMessages(p *client.ClientMock, msgType string) int {
	count := 0
	for _, message := range p.GetSentMessages() {
		if message.Type == msgType {
			count++
		}
	}
	return count
}

func TestBustEndsTheTurnOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		tb := newTable(t, "1,2,2,3,4,6, 2,2,3,3,4, 1,2,2,3,4,6")
		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, false, 0)
		tb.mustSend(tb.p1, "roll", nil) // bust

		if !tb.snapshot().Busted {
			t.Error("the state does not show the bust")
		}
		time.Sleep(tb.game.BustDelay / 2)
		tb.assertRefused(tb.p1, ErrBusted)
		tb.assertRefused(tb.p2, ErrNotYourTurn)

		time.Sleep(tb.game.BustDelay / 2)
		synctest.Wait()
		state := tb.snapshot()
		if state.CurrentTurn != "p2" || state.Busted {
			t.Fatalf("after the bust: turn %q, busted %t, want p2 to start", state.CurrentTurn, state.Busted)
		}
		if p1 := state.Players["p1"]; p1.Score != 0 || p1.RoundScore != 0 || p1.TurnScore != 0 {
			t.Errorf("the bust kept points: %+v", *p1)
		}

		tb.mustSend(tb.p2, "roll", nil)
		time.Sleep(2 * tb.game.BustDelay)
		synctest.Wait()
		if tb.snapshot().CurrentTurn != "p2" {
			t.Error("the bust also ended the next turn")
		}
		if got := tb.countMessages(tb.p2, "busted"); got != 1 {
			t.Errorf("got %d busted messages, want 1", got)
		}
	})
}

func TestLeavingAfterABust(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		tb := newTable(t, "1,2,2,3,4,6, 2,2,3,3,4")
		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, false, 0)
		tb.mustSend(tb.p1, "roll", nil) // bust
		tb.room.Run(func() error {
			tb.game.OnClientLeave(tb.p1, tb.room)
			return nil
		})

		time.Sleep(tb.game.BustDelay)
		synctest.Wait()
		state := tb.snapshot()
		if score := state.Players["p1"].Score; score != 0 {
			t.Errorf("leaving banked %d points of a busted turn", score)
		}
		if state.CurrentTurn != "p2" {
			t.Errorf("turn %q, want p2", state.CurrentTurn)
		}
	})
}

func TestRollNeedsDiceSetAside(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		tb := newTable(t, "1,2,2,3,4,6, 1,1,1,5,5, 1,2,2,3,4,6")
		assertNoRoll := func() {
			t.Helper()
			before := tb.snapshot()
			if err := tb.send(tb.p1, "roll", nil); !errors.Is(err, ErrNothingSetAside) {
				t.Errorf("roll: got error %v, want %v", err, ErrNothingSetAside)
			}
			if after := tb.snapshot(); !reflect.DeepEqual(after, before) {
				t.Errorf("the refused roll changed the game\nfrom %+v\nto   %+v", before, after)
			}
		}

		tb.mustSend(tb.p1, "roll", nil)
		assertNoRoll()
		tb.mustSend(tb.p1, "select", interfaces.M{"diceIndex": 0})
		assertNoRoll()
		tb.mustSend(tb.p1, "set_aside", interfaces.M{"endTurn": false})

		tb.mustSend(tb.p1, "roll", nil)
		assertNoRoll()
		tb.setAside(tb.p1, false, 0, 1, 2, 3, 4)

		tb.mustSend(tb.p1, "roll", nil) // six fresh dice
		if count := len(tb.snapshot().Dice); count != MAX_DICE {
			t.Errorf("rolled %d dice after all were set aside, want %d", count, MAX_DICE)
		}
		assertNoRoll()
		if tb.snapshot().CurrentTurn != "p1" {
			t.Error("refused rolls ended the turn")
		}
	})
}

func TestUnrolledDiceCanNotBeSetAside(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		tb := newTable(t, "1,2,2,3,4,6, 1,2,2,3,4")
		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, false, 0)

		before := tb.snapshot()
		for index := range before.Dice {
			if err := tb.send(tb.p1, "select", interfaces.M{"diceIndex": index}); !errors.Is(err, ErrNotRolled) {
				t.Errorf("select %d: got error %v, want %v", index, err, ErrNotRolled)
			}
		}
		for _, endTurn := range []bool{false, true} {
			if err := tb.send(tb.p1, "set_aside", interfaces.M{"endTurn": endTurn}); !errors.Is(err, ErrNotRolled) {
				t.Errorf("set_aside %t: got error %v, want %v", endTurn, err, ErrNotRolled)
			}
		}
		if after := tb.snapshot(); !reflect.DeepEqual(after, before) {
			t.Errorf("refused moves changed the game\nfrom %+v\nto   %+v", before, after)
		}

		tb.mustSend(tb.p1, "roll", nil)
		if count := len(tb.snapshot().Dice); count != 5 {
			t.Errorf("rolled %d dice, want the 5 that are left", count)
		}
	})
}

func TestReconnectingAfterABust(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		tb := newTable(t, "1,2,2,3,4,6, 2,2,3,3,4, 1,2,2,3,4,6")
		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, false, 0)
		tb.mustSend(tb.p1, "roll", nil) // bust

		back := client.NewClientMock("p1-back")
		tb.room.Run(func() error {
			tb.room.Leave(tb.p1)
			if err := tb.room.Join(back); err != nil {
				return err
			}
			return tb.game.OnClientReconnect(back, tb.room, tb.p1.ID())
		})
		tb.assertRefused(back, ErrBusted)

		time.Sleep(tb.game.BustDelay)
		synctest.Wait()
		state := tb.snapshot()
		if state.CurrentTurn != "p2" || state.Busted {
			t.Errorf("after the bust: turn %q, busted %t, want p2 to start", state.CurrentTurn, state.Busted)
		}
		if player := state.Players[back.ID()]; player == nil || player.Score != 0 || player.RoundScore != 0 {
			t.Errorf("the bust kept points: %+v", player)
		}
		for _, message := range tb.p2.GetSentMessages() {
			if message.Type != "busted" {
				continue
			}
			if id := message.Data.(*BustedResponse).ClientID; id != back.ID() {
				t.Errorf("the bust names client %q, but the player is %q now", id, back.ID())
			}
		}
		if got := tb.countMessages(tb.p2, "busted"); got != 1 {
			t.Errorf("got %d busted messages, want 1", got)
		}
	})
}

func TestNoMovesAfterTheGame(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		tb := newTable(t, "1,2,2,3,4,6")
		tb.room.State().(*GameState).TargetScore = 100
		tb.mustSend(tb.p1, "roll", nil)
		tb.setAside(tb.p1, true, 0)

		if winner := tb.snapshot().Winner; winner != "p1" {
			t.Fatalf("winner %q, want p1", winner)
		}
		tb.assertRefused(tb.p1, ErrNotYourTurn)
		tb.assertRefused(tb.p2, ErrNotYourTurn)
	})
}

// The player next to the bot passes, so the bot has to finish each turn and the game itself
func TestBotPlaysToTheEnd(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		registry := game.NewRegistry()
		diceGame := NewDiceGame()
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

		start := time.Now()
		for winner := ""; winner == ""; {
			time.Sleep(time.Second)
			synctest.Wait() // the bot has seen that its turn ended
			r.Run(func() error {
				state := r.State().(*GameState)
				winner = state.Winner
				if state.CurrentTurn == human.ID() {
					diceGame.handleEndTurn(r)
					broadcastGameState(r)
				}
				if time.Since(start) > 24*time.Hour {
					t.Errorf("the bot is stuck: %+v", *state)
					winner = "nobody"
				}
				return nil
			})
		}
	})
}
