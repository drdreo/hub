package owe_drahn

import (
	"bytes"
	"encoding/json"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/rs/zerolog"
	"github.com/rs/zerolog/log"

	"gameserver/internal/interfaces"
	"gameserver/internal/testicles"
)

// logs keeps what the game logs. The global logger is only set once, before all tests, because the timers of
// earlier tests can still use it.
var logs logRecorder

func TestMain(m *testing.M) {
	log.Logger = zerolog.New(&logs)
	os.Exit(m.Run())
}

type logRecorder struct {
	mu     sync.Mutex
	logged bytes.Buffer
}

func (r *logRecorder) Write(p []byte) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.logged.Write(p)
	return os.Stderr.Write(p)
}

// take returns what was logged since the last call
func (r *logRecorder) take() string {
	r.mu.Lock()
	defer r.mu.Unlock()
	defer r.logged.Reset()
	return r.logged.String()
}

// last decodes the newest message of a type that a player received
func (tb *table) last(player int, msgType string, into any) {
	tb.t.Helper()
	messages := tb.th.Clients[tb.ids[player]].GetSentMessages()
	for i := len(messages) - 1; i >= 0; i-- {
		if messages[i].Type == msgType {
			raw, err := json.Marshal(messages[i].Data)
			if err != nil {
				tb.t.Fatal(err)
			}
			if err := json.Unmarshal(raw, into); err != nil {
				tb.t.Fatal(err)
			}
			return
		}
	}
	tb.t.Fatalf("player %d got no %s", player, msgType)
}

func TestOnlyThePlayerWhoseTurnItIsActs(t *testing.T) {
	tb := sit(t, 3)
	tb.start("5,5")
	tb.must(0, "roll", nil)
	tb.must(1, "roll", nil)
	for _, other := range []int{0, 1} {
		tb.refused(other, "roll", nil)
		tb.refused(other, "loseLife", nil)
		tb.refused(other, "chooseNextPlayer", interfaces.M{"nextPlayerId": tb.ids[other]})
	}
	if tb.state.CurrentTurn != tb.ids[2] || tb.state.CurrentValue != 10 {
		t.Error("the turn should not change")
	}
}

func TestChoosingNeedsALostLifeAndALivingPlayer(t *testing.T) {
	tb := sit(t, 3)
	tb.start("5,5,6,5,5")
	tb.send(0, "chooseNextPlayer", interfaces.M{"nextPlayerId": tb.ids[2]})
	if tb.state.CurrentTurn != tb.ids[0] {
		t.Error("a player passed the turn without losing a life")
	}
	for i := range 3 {
		tb.must(i, "roll", nil) // the last one busts with 16
	}
	tb.must(0, "roll", nil)
	tb.must(1, "roll", nil)
	tb.must(0, "loseLife", nil)
	tb.send(0, "chooseNextPlayer", interfaces.M{"nextPlayerId": tb.ids[2]})
	if tb.state.CurrentTurn != tb.ids[0] {
		t.Error("the turn went to a dead player")
	}
}

func TestThreesDoNotCountAndFifteenSurvives(t *testing.T) {
	tb := sit(t, 2)
	tb.start("4,5,6,3")
	for i, want := range []int{4, 9, 15, 15} {
		tb.must(i%2, "roll", nil)
		if tb.state.CurrentValue != want {
			t.Fatalf("roll %d: total %d, want %d", i, tb.state.CurrentValue, want)
		}
	}
	if len(tb.game.GetPlayersAlive(tb.state)) != 2 {
		t.Error("nobody should have died")
	}
}

func TestLifeCanOnlyBeGivenUpFromTen(t *testing.T) {
	tb := sit(t, 2)
	tb.start("5,4,1")
	tb.must(0, "roll", nil)
	tb.must(1, "roll", nil)
	tb.refused(0, "loseLife", nil) // 9
	tb.must(0, "roll", nil)
	tb.must(1, "loseLife", nil) // 10
	tb.refused(1, "loseLife", nil)
	if life := tb.state.Players[tb.ids[1]].Life; life != 5 {
		t.Errorf("expected 5 lives after giving up one, got %d", life)
	}
}

func TestRollingInsteadOfChoosingIsNoError(t *testing.T) {
	tb := sit(t, 2)
	tb.start("6,6,4")
	tb.must(0, "roll", nil)
	tb.must(1, "roll", nil)
	tb.must(0, "loseLife", nil)

	logs.take()
	tb.must(0, "roll", nil)
	if logged := logs.take(); !strings.Contains(logged, "setting next player") || strings.Contains(logged, `"level":"error"`) {
		t.Errorf("expected logs without an error, got:\n%s", logged)
	}
	if tb.state.Players[tb.ids[0]].IsChoosing || tb.state.CurrentTurn != tb.ids[1] || tb.state.CurrentValue != 4 {
		t.Error("the roll should count and end the turn")
	}
}

type delays struct {
	*delayedRoom
	after []time.Duration
}

func (r *delays) After(d time.Duration, fn func()) {
	r.after = append(r.after, d)
	r.delayedRoom.After(d, fn)
}

func TestResultAndNextGameAreAnnounced(t *testing.T) {
	tb := sit(t, 2)
	room := &delays{delayedRoom: tb.room}
	for _, id := range tb.ids {
		tb.th.Clients[id].SetRoom(room)
	}
	tb.start("6,6,6")
	if tb.state.Players[tb.ids[0]].IsReady {
		t.Error("players should not be shown as ready during the game")
	}
	for i := range 3 {
		tb.must(i%2, "roll", nil)
	}
	var over struct{ Winner string }
	tb.last(0, "gameOver", &over)
	if want := tb.state.Players[tb.ids[1]].Name; over.Winner != want || want == tb.state.Players[tb.ids[0]].Name {
		t.Errorf("winner %q, want %q", over.Winner, want)
	}
	var roll struct{ Dice, Total int }
	tb.last(1, "rolledDice", &roll)
	if roll.Dice != 6 || roll.Total != 18 {
		t.Errorf("unexpected last roll %+v", roll)
	}
	if len(room.after) != 1 || room.after[0] != 5*time.Second {
		t.Fatalf("next game should start after 5s, got %v", room.after)
	}
	tb.room.scheduled[0]()
	var next struct {
		Started, Over bool
		Players       []struct{ Life int }
	}
	tb.last(1, "gameInit", &next)
	if next.Started || next.Over || len(next.Players) != 2 || next.Players[0].Life != 6 {
		t.Errorf("unexpected new game %+v", next)
	}
}

func TestLobby(t *testing.T) {
	tb := sit(t, 3)
	tb.must(0, "ready", true)
	tb.must(0, "ready", false)
	tb.must(1, "ready", true)
	tb.must(2, "ready", true)
	if tb.state.Started {
		t.Fatal("started although one player took ready back")
	}
	tb.must(1, "ready", false)
	tb.game.OnClientLeave(tb.th.Clients[tb.ids[2]], tb.room)
	if len(tb.state.PlayerOrder) != 2 {
		t.Errorf("the player who left still has a turn: %v", tb.state.PlayerOrder)
	}
	tb.ids = tb.ids[:2]
	tb.start("6")
	late := tb.th.CreateClient("late")
	tb.game.OnClientJoin(late, tb.room, interfaces.CreateRoomOptions{PlayerName: "late"})
	if len(tb.state.Players) != 2 {
		t.Error("a latecomer got a seat in the running game")
	}
	if _, ok := testicles.FindMessageByType(late.GetSentMessages(), "error"); !ok {
		t.Error("the latecomer should be told that the game has started")
	}
}

func TestEveryoneCanStart(t *testing.T) {
	tb := sit(t, 3)
	starters := map[string]bool{}
	for range 200 { // misses one of three with a chance of 3*(2/3)^200
		tb.game.start(tb.state)
		starters[tb.state.CurrentTurn] = true
	}
	if len(starters) != 3 {
		t.Errorf("only %d of 3 players ever start", len(starters))
	}
}

func TestNewMainBetNeedsReadyAgain(t *testing.T) {
	tb := sit(t, 3)
	ready := func(want ...bool) {
		t.Helper()
		for i, id := range tb.ids {
			if got := tb.state.Players[id].IsReady; got != want[i] {
				t.Errorf("player %d ready: %v, want %v", i, got, want[i])
			}
		}
	}
	tb.must(0, "ready", true)
	tb.must(1, "ready", true)
	tb.must(2, "set_main_bet", interfaces.M{"amount": tb.state.MainBet})
	ready(true, true, false) // the bet is still the same
	tb.must(0, "set_main_bet", interfaces.M{"amount": 50})
	ready(true, false, false)

	tb.must(2, "ready", true)
	if tb.state.Started {
		t.Error("started although one player did not agree to the new bet")
	}
}

func TestSpectatorCanNotSetTheMainBet(t *testing.T) {
	tb := sit(t, 2)
	spectator := tb.th.CreateClient("spectator")
	if err := tb.game.HandleMessage(spectator, tb.room, "set_main_bet", []byte(`{"amount":50}`)); err == nil {
		t.Error("expected an error for a client that is not a player")
	}
	if tb.state.MainBet != 1 {
		t.Errorf("the main bet changed to %v", tb.state.MainBet)
	}
}
