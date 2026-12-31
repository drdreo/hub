package owe_drahn_2

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"gameserver/internal/client"
	"gameserver/internal/interfaces"
)

// waitsFor checks what the screens of c were last told about the start of the next round.
func (s *seated) waitsFor(c *client.ClientMock, what string, most time.Duration) {
	s.Helper()
	w := last(s.T, c, "extras")["extras"].(Extras).Wait
	switch {
	case what == "" && w != nil:
		s.Fatalf("still waiting: %+v", w)
	case what == "":
	case w == nil || w.For != what || w.Left > most.Milliseconds() || w.Left < (most-time.Second).Milliseconds():
		s.Fatalf("want to wait %v for %s, got %+v", most, what, w)
	}
}

// asked is a table of two where everybody is ready, but b has not answered a yet.
func asked(t *testing.T) (s *seated, a, b *client.ClientMock, bet string) {
	s = open(t)
	a, _, _ = s.join("a", "")
	b, _, _ = s.join("b", "")
	s.must(a, M{"t": "bet", "target": "s2", "amount": 5})
	s.ready(b, a)
	s.phase("lobby", 0)
	s.waitsFor(b, "answer", 8*time.Second)
	return s, a, b, s.t.extras.Bets[0].ID
}

func TestAnOpenBetHoldsTheStart(t *testing.T) {
	s, _, b, bet := asked(t)
	s.must(b, M{"t": "answer", "bet": bet, "yes": true})
	s.phase("playing", 1)
	s.status("on")

	s, _, b, bet = asked(t)
	s.must(b, M{"t": "answer", "bet": bet, "yes": false})
	s.phase("playing", 1)

	s, a, b, bet := asked(t)
	s.must(a, M{"t": "cancel", "bet": bet})
	s.phase("playing", 1)
	paid := last(t, b, "update")["extras"].([]moment)
	if paid[0].Extras.Wait != nil {
		t.Fatalf("the round is on, but the screens wait: %+v", paid[0].Extras.Wait)
	}

	// Nobody waits forever.
	s, _, _, _ = asked(t)
	at := s.t.holdAt
	s.g.tick(s.room, s.t, at.Add(-time.Millisecond))
	s.phase("lobby", 0)
	s.g.tick(s.room, s.t, at)
	s.phase("playing", 1)
	s.status("void")
}

func TestAnotherBetDoesNotHoldTheStartForLonger(t *testing.T) {
	s, _, b, bet := asked(t)
	c, _, _ := s.join("c", "")
	s.waitsFor(b, "", 0) // c is not ready, so nobody waits for the bet
	s.ready(c)
	s.waitsFor(b, "answer", 8*time.Second)
	at := s.t.holdAt
	s.must(c, M{"t": "bet", "target": "s1", "amount": 5})
	s.must(b, M{"t": "answer", "bet": bet, "yes": true})
	s.phase("lobby", 0)
	if s.t.holdAt != at {
		t.Fatalf("the start moved from %v to %v", at, s.t.holdAt)
	}
	s.g.tick(s.room, s.t, at)
	s.phase("playing", 1)
}

func TestWhoHoldsTheStartCanLeaveOrChangeTheirMind(t *testing.T) {
	s, a, b, _ := asked(t)
	s.must(b, M{"t": "ready", "ready": false})
	s.waitsFor(a, "", 0)
	s.g.tick(s.room, s.t, time.Now().Add(time.Minute))
	s.phase("lobby", 0)
	s.status("open")

	s, _, b, _ = asked(t)
	c, _, _ := s.join("c", "")
	s.ready(c)
	s.phase("lobby", 0)
	s.g.OnClientLeave(b, s.room)
	s.phase("playing", 1)
	s.status("void")
}

func TestBotsAnswerBeforeTheTimeIsUp(t *testing.T) {
	s := open(t)
	a, _, _ := s.join("a", "")
	s.bot("bot")
	s.must(a, M{"t": "bet", "target": "s2", "amount": 5})
	s.ready(a)
	s.phase("lobby", 0)
	s.g.tick(s.room, s.t, time.Now().Add(botThinks+botThinksMax))
	s.phase("playing", 1)
	s.status("on")
}

func TestTheScreensKnowHowLongTheResultStays(t *testing.T) {
	s, a, _, _ := over(t)
	paid := last(t, a, "update")["extras"].([]moment)
	if w := paid[0].Extras.Wait; w != nil {
		t.Fatalf("the death already tells that it is over: %+v", w)
	}
	w := paid[len(paid)-1].Extras.Wait
	if stays := s.t.resetAt.Sub(time.Now()).Milliseconds(); w == nil || w.For != "ready" || w.Left < stays-1000 || w.Left > stays+1000 {
		t.Fatalf("want %d ms to get ready, got %+v", stays, w)
	}
	s.g.tick(s.room, s.t, s.t.resetAt.Add(time.Millisecond))
	if w := last(t, a, "update")["extras"].([]moment)[0].Extras.Wait; w != nil {
		t.Fatalf("back in the lobby, but the screens wait: %+v", w)
	}
}

func TestThePauseBetweenRoundsStandsStillWithTheTable(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		s, a, b, c := over(t)
		key := last(t, a, "welcome")["key"].(string)
		left := time.Until(s.t.resetAt)
		for _, x := range []interfaces.Client{a, b, c} {
			s.room.Leave(x)
		}
		s.g.tick(s.room, s.t, time.Now())
		time.Sleep(20 * time.Second)
		back, _, _ := s.join("a2", key)
		if w := last(t, back, "welcome")["extras"].(Extras).Wait; w == nil || w.Left != left.Milliseconds() {
			t.Fatalf("want %d ms left, got %+v", left.Milliseconds(), w)
		}
		s.room.Close()
	})
}

func TestTheTableSeesWhoIsWatching(t *testing.T) {
	s, a, b, _ := playing(t)
	watching := func() []Watcher { return last(t, a, "extras")["extras"].(Extras).Watching }
	come := func(id, name string, look int) *client.ClientMock {
		c := client.NewClientMock(id)
		if err := s.room.Join(c); err != nil {
			t.Fatal(err)
		}
		options, _ := json.Marshal(M{"look": look})
		s.g.OnClientJoin(c, s.room, interfaces.CreateRoomOptions{PlayerName: name, Options: options})
		return c
	}
	zenzi := come("z", "  Zenzi with a very long name", 7)
	if got := watching(); !slices.Equal(got, []Watcher{{Name: "Zenzi with a ver", Look: 7}}) {
		t.Fatalf("got %+v", got)
	}
	if got := last(t, zenzi, "welcome")["extras"].(Extras).Watching; len(got) != 1 {
		t.Fatalf("Zenzi does not see that the table knows: %+v", got)
	}
	flo := come("f", " ", 99)
	if got := watching(); len(got) != 2 || got[1] != (Watcher{Name: "Gast"}) {
		t.Fatalf("got %+v", got)
	}
	s.g.OnClientLeave(flo, s.room)
	if got := watching(); len(got) != 1 {
		t.Fatalf("Flo left: %+v", got)
	}
	gone := come("g", "Gone", 1)
	s.drop(gone)
	if got := watching(); len(got) != 1 {
		t.Fatalf("somebody lost the line: %+v", got)
	}
	n := len(messages(a, "extras"))
	s.g.tick(s.room, s.t, time.Now())
	if len(messages(a, "extras")) != n {
		t.Error("told again without news")
	}
	s.die(a)
	s.die(b)
	s.g.tick(s.room, s.t, s.t.resetAt.Add(time.Millisecond))
	if got := watching(); len(got) != 0 || len(s.t.state.Players) != 4 {
		t.Fatalf("Zenzi has a seat now: %+v", got)
	}
}

func TestBotsHurryWhenOnlyTheyAreAlive(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		s := open(t)
		a, _, _ := s.join("a", "")
		for _, id := range []string{"b1", "b2", "b3"} {
			s.bot(id)
		}
		s.ready(a)
		pause := func(total int) (show, think time.Duration) {
			s.t.state.Total = total
			s.g.tick(s.room, s.t, s.t.turnAt.Add(time.Millisecond))
			return time.Until(s.t.turnFrom), s.thinks()
		}
		s.must(a, M{"t": "roll"})
		if show, think := pause(1); show != 1900*time.Millisecond || think != 300*time.Millisecond {
			t.Fatalf("a is alive, but the bots rush: %v and %v", show, think)
		}
		*s.t.state.Turn = "s1"
		s.die(a)
		if show := time.Until(s.t.turnFrom); show < 5*time.Second {
			t.Fatalf("a dies in only %v", show)
		}
		if show, think := pause(1); show != 1900*time.Millisecond || think != 75*time.Millisecond {
			t.Fatalf("a low roll takes %v and %v", show, think)
		}
		if show, think := pause(10); show != 3300*time.Millisecond || think != 250*time.Millisecond {
			t.Fatalf("a risky roll takes %v and %v", show, think)
		}
		s.room.Close()
	})
}

func TestLookingThroughTheWindow(t *testing.T) {
	s, a, _, _ := playing(t)
	keys := last(t, a, "welcome")["key"].(string)
	look := func(s *seated) M {
		c := client.NewClientMock("curious")
		if err := s.room.Join(c); err != nil {
			t.Fatal(err)
		}
		options, _ := json.Marshal(M{"peek": true, "key": keys})
		s.g.OnClientJoin(c, s.room, interfaces.CreateRoomOptions{PlayerName: "?", Options: options})
		if s.room.Clients()["curious"] != nil || c.Room() != nil || len(messages(c, "welcome")) != 0 {
			t.Fatal("looking is not joining")
		}
		return last(t, c, "peek")
	}
	s.die(a)
	s.join("late", "")
	before, told := s.t.turnAt, len(messages(a, "extras"))+len(messages(a, "update"))
	got := look(s)
	people := got["players"].([]M)
	if got["phase"] != "playing" || len(people) != 3 || people[0]["name"] != "a" || people[0]["alive"] != false || people[1]["alive"] != true {
		t.Fatalf("got %+v", got)
	}
	if w := got["watching"].([]Watcher); len(w) != 1 || w[0].Name != "late" {
		t.Fatalf("got %+v", w)
	}
	raw, _ := json.Marshal(got)
	if strings.Contains(string(raw), keys) || strings.Contains(string(raw), `"id"`) {
		t.Fatalf("a stranger learns too much: %s", raw)
	}
	if s.t.turnAt != before || len(messages(a, "extras"))+len(messages(a, "update")) != told || s.t.seats["a"] != "s1" {
		t.Fatal("the table noticed")
	}

	// A table without anybody stays asleep.
	s = open(t)
	s.t.ticking = false
	if got := look(s); len(got["players"].([]M)) != 0 || s.t.ticking {
		t.Fatalf("got %+v, and the clock runs: %v", got, s.t.ticking)
	}
	s.room.Close()
}
