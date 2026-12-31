package owe_drahn_2

import (
	"fmt"
	"slices"
	"testing"
	"testing/synctest"
	"time"

	"gameserver/internal/client"
	"gameserver/internal/interfaces"
)

// over plays a round of a, b and c to its end. c survives.
func over(t *testing.T, lobby ...func(s *seated, a, b, c interfaces.Client)) (s *seated, a, b, c *client.ClientMock) {
	t.Helper()
	s, a, b, c = playing(t, lobby...)
	s.die(a)
	s.die(b)
	s.phase("over", 1)
	return
}

// drop loses the line of somebody, and lets the table notice.
func (s *seated) drop(c interfaces.Client) {
	s.Helper()
	s.room.Leave(c)
	s.g.tick(s.room, s.t, time.Now())
}

func (s *seated) ready(who ...*client.ClientMock) {
	s.Helper()
	for _, c := range who {
		s.must(c, M{"t": "ready", "ready": true})
	}
}

func (s *seated) phase(want string, round int) {
	s.Helper()
	if got := s.t.state; got.Phase != want || got.Round != round {
		s.Fatalf("want %s in round %d, got %+v", want, round, got)
	}
}

// isReady tells which seats are ready.
func (s *seated) isReady(want ...string) {
	s.Helper()
	got := []string{}
	for _, p := range s.t.state.Players {
		if p.Ready {
			got = append(got, p.ID)
		}
	}
	if !slices.Equal(got, want) {
		s.Fatalf("want %v ready, got %v", want, got)
	}
}

func kinds(m M) (out []string) {
	for _, e := range m["events"].([]Event) {
		out = append(out, e.kind())
	}
	return
}

func TestTheNextRoundStartsAsSoonAsAllAreIn(t *testing.T) {
	s, a, b, c := over(t)
	s.isReady() // what they said before the last round is used up
	s.ready(a, b)
	s.isReady("s1", "s2")
	if got := kinds(last(t, c, "update")); !slices.Equal(got, []string{"readied"}) {
		t.Fatalf("c sees %v", got)
	}
	s.must(a, M{"t": "ready", "ready": false})
	s.ready(c)
	s.phase("over", 1)
	s.ready(a)
	s.phase("playing", 2)
	if got := kinds(last(t, c, "update")); !slices.Equal(got, []string{"readied", "started", "turn"}) {
		t.Fatalf("c sees %v", got)
	}
	// The end of the first round must not reset the second.
	from := s.t.turnFrom
	s.g.tick(s.room, s.t, from.Add(10*time.Second))
	s.phase("playing", 2)
	if s.t.state.Rolls != 0 {
		t.Fatal("the clock did not start over")
	}
}

func TestBotsAreInAtOnce(t *testing.T) {
	s := open(t)
	a, _, _ := s.join("a", "")
	s.bot("bot")
	s.ready(a)
	s.die(a)
	s.phase("over", 1)
	s.isReady("s2")
	s.ready(a)
	s.phase("playing", 2)
}

func TestTheStakeStaysAsItWasAtTheEnd(t *testing.T) {
	s, a, b, c := over(t)
	if s.say(a, M{"t": "stake", "amount": 50}) == nil || s.say(a, M{"t": "bet", "target": "s2", "amount": 5}) == nil {
		t.Fatal("chips were negotiated between two rounds")
	}
	s.ready(a, b, c)
	s.die(a)
	s.die(b)
	s.chips(map[string]int{"s1": -10, "s2": -10, "s3": 20})
}

func TestOldBetsAreGoneInTheNextRound(t *testing.T) {
	s, a, b, c := over(t, func(s *seated, a, b, _ interfaces.Client) { s.bet(a, b, 10) })
	s.status("lost")
	s.ready(a, b, c)
	u := last(t, c, "update")
	paid := u["extras"].([]moment)
	if e := u["events"].([]Event)[paid[0].At]; e.kind() != "started" || len(paid[0].Extras.Bets) != 0 {
		t.Fatalf("the screens still show the old bets at %v: %+v", e, paid)
	}
	s.die(a)
	s.die(b)
	s.chips(map[string]int{"s1": -20, "s3": 20}) // the bet was paid once
}

func TestWhoeverIsAwayPlaysAlong(t *testing.T) {
	s, a, b, c := playing(t)
	key := last(t, a, "welcome")["key"].(string)
	s.die(a)
	s.drop(a)
	s.die(b)
	s.ready(b, c)
	s.phase("playing", 2)
	if p := s.t.state.player("s1"); p == nil || p.Connected || p.Lives != startLives || *s.t.state.Turn != "s1" {
		t.Fatalf("want s1 away and on turn, got %+v", s.t.state)
	}
	if got := s.thinks(); got != awayTime {
		t.Fatalf("the table waits %v for somebody who is away", got)
	}
	if _, seat, _ := s.join("a2", key); seat != "s1" {
		t.Fatalf("a came back to %q", seat)
	}
}

func TestTheLastOneMissingDropsOrLeaves(t *testing.T) {
	s, a, b, c := over(t)
	s.ready(a, b)
	s.drop(c)
	s.phase("playing", 2)
	if s.t.state.player("s3") == nil {
		t.Fatal("s3 was thrown out")
	}

	s, a, b, c = over(t)
	s.ready(a, b)
	s.g.OnClientLeave(c, s.room)
	s.phase("playing", 2)
	if len(s.t.state.Players) != 2 {
		t.Fatalf("want two players, got %+v", s.t.state.Players)
	}
}

func TestNobodyPlaysAlone(t *testing.T) {
	// Away is not enough to play against.
	s := open(t)
	a, _, _ := s.join("a", "")
	b, _, key := s.join("b", "")
	s.ready(a, b)
	s.die(a)
	s.drop(b)
	s.ready(a)
	s.phase("over", 1)
	s.g.tick(s.room, s.t, s.t.resetAt.Add(time.Millisecond))
	s.phase("lobby", 1)
	// Back in time: both are in.
	s.join("b2", key)
	s.phase("playing", 2)

	// The only one left waits for company, and does not have to say so again.
	s = open(t)
	a, _, _ = s.join("a", "")
	b, _, _ = s.join("b", "")
	s.ready(a, b)
	s.g.OnClientLeave(b, s.room)
	s.ready(a)
	s.phase("over", 1)
	s.g.tick(s.room, s.t, s.t.resetAt.Add(time.Millisecond))
	s.phase("lobby", 1)
	s.isReady("s1")
	s.bot("bot")
	s.phase("playing", 2)
}

func TestBotsDoNotGoOnWithoutPeople(t *testing.T) {
	s := open(t)
	a, _, _ := s.join("a", "")
	s.bot("bot1")
	s.bot("bot2")
	s.ready(a)
	s.die(a)
	s.t.state.Total, s.t.state.player("s2").Lives = limit, 1 // the last life is not for sale
	s.g.tick(s.room, s.t, s.t.turnAt.Add(time.Millisecond))
	s.phase("over", 1)
	s.g.OnClientLeave(a, s.room)
	s.phase("over", 1)
	s.room.Leave(a)
	s.g.tick(s.room, s.t, s.t.resetAt.Add(time.Hour))
	s.phase("over", 1) // the clocks stand still
}

func TestTheLobbyKeepsWhoIsIn(t *testing.T) {
	s, a, b, c := over(t)
	s.ready(a, b)
	s.g.tick(s.room, s.t, s.t.resetAt.Add(-time.Millisecond))
	s.phase("over", 1)
	s.g.tick(s.room, s.t, s.t.resetAt.Add(time.Millisecond))
	s.phase("lobby", 1)
	s.isReady("s1", "s2")
	s.ready(c)
	s.phase("playing", 2)
}

func TestWhoeverWaitedForASeatPlaysTheNextRound(t *testing.T) {
	s, a, b, c := playing(t)
	late, _, _ := s.join("late", "")
	s.die(a)
	s.drop(a)
	s.t.gone["s1"] = time.Now().Add(-time.Hour)
	s.die(b)
	s.ready(b)
	s.g.tick(s.room, s.t, time.Now().Add(time.Second))
	s.phase("over", 1)
	s.ready(c)
	s.phase("over", 1)
	now := time.Now().Add(time.Second)
	s.g.tick(s.room, s.t, now) // long before the 9 seconds are over
	s.phase("lobby", 1)
	if last(t, late, "welcome")["you"] == "" {
		t.Fatal("no seat for late")
	}
	s.isReady("s1", "s2", "s3") // s1 is away and plays along
	s.g.tick(s.room, s.t, now.Add(lobbyGrace-time.Second))
	s.ready(late)
	s.phase("playing", 2)
	if len(s.t.state.Players) != 4 {
		t.Fatalf("somebody was thrown out: %+v", s.t.state.Players)
	}
}

func TestAWaiterWhoLeftHoldsNobodyUp(t *testing.T) {
	s, a, b, c := playing(t)
	late, _, _ := s.join("late", "")
	s.die(a)
	s.die(b)
	s.ready(a, b)
	s.room.Leave(late)
	s.ready(c)
	s.phase("playing", 2)

	// Gone just after the table decided to make room.
	s, a, b, c = playing(t)
	late, _, _ = s.join("late", "")
	s.die(a)
	s.die(b)
	s.ready(a, b, c)
	s.phase("over", 1)
	s.room.Leave(late)
	s.g.tick(s.room, s.t, time.Now().Add(time.Second))
	s.phase("playing", 2)
}

func TestSleepersAreCalledOut(t *testing.T) {
	slept := func(c *client.ClientMock) any { return last(t, c, "update")["events"].([]Event)[0]["slept"] }
	s, a, b, c := playing(t)
	if s.thinks() != 30*time.Second {
		t.Fatalf("a person has %v", s.thinks())
	}
	s.g.tick(s.room, s.t, s.t.turnAt.Add(time.Millisecond))
	if slept(c) != true {
		t.Error("nobody is told that a slept")
	}
	s.must(b, M{"t": "roll"})
	if slept(c) != nil {
		t.Error("b was awake")
	}
	s.t.state.Total = 14
	s.g.tick(s.room, s.t, s.t.turnAt.Add(time.Millisecond))
	if e := last(t, a, "update")["events"].([]Event)[0]; e.kind() != "owed" || e["slept"] != true {
		t.Errorf("c slept while turning it down: %v", e)
	}
	if got := s.thinks(); got != 5*time.Second {
		t.Errorf("the table waits another %v for somebody who sleeps", got)
	}
	at := s.t.turnAt
	s.drop(c)
	s.join("c2", last(t, c, "welcome")["key"].(string))
	if s.t.turnAt != at {
		t.Errorf("coming back moved the clock from %v to %v", at, s.t.turnAt)
	}
	s.g.tick(s.room, s.t, s.t.turnAt.Add(time.Millisecond))
	if e := last(t, a, "update")["events"].([]Event)[0]; e.kind() != "chose" || e["slept"] != true {
		t.Errorf("c slept while choosing: %v", e)
	}
	s.drop(a)
	s.g.tick(s.room, s.t, s.t.turnAt.Add(time.Millisecond))
	if slept(b) != nil {
		t.Error("a is away, not asleep")
	}
}

func TestBotsAreQuickUntilItGetsDangerous(t *testing.T) {
	g := NewGame(func() float64 { return 0 }, 1)
	for _, x := range []struct {
		total       int
		choosing    bool
		least, most time.Duration
	}{
		{0, false, 300 * time.Millisecond, 700 * time.Millisecond},
		{9, false, 300 * time.Millisecond, 700 * time.Millisecond},
		{10, false, time.Second, 2500 * time.Millisecond},
		{0, true, time.Second, 2500 * time.Millisecond},
	} {
		s := &State{Total: x.total, Choosing: x.choosing}
		g.rng = func() float64 { return 0 }
		if got := g.botTime(s); got != x.least {
			t.Errorf("at %d, choosing %v: a bot takes at least %v", x.total, x.choosing, got)
		}
		g.rng = func() float64 { return 1 }
		if got := g.botTime(s); got != x.most {
			t.Errorf("at %d, choosing %v: a bot takes at most %v", x.total, x.choosing, got)
		}
	}
}

func TestTheTableWaitsForWhatTheScreensShow(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		s, a, b, c := playing(t)
		beat := func() time.Duration { return time.Until(s.t.turnFrom) }
		s.must(a, M{"t": "roll"})
		if got := beat(); got != 1900*time.Millisecond {
			t.Errorf("a low roll takes %v", got)
		}
		s.t.state.Total = 9
		s.must(b, M{"t": "roll"})
		if got := beat(); got != 3300*time.Millisecond {
			t.Errorf("a roll to 10 takes %v", got)
		}
		s.t.state.Total = 14
		s.must(c, M{"t": "roll"})
		if got := beat(); got != 3800*time.Millisecond {
			t.Errorf("a roll to 15 takes %v", got)
		}
		s.die(a)
		if got := beat(); got != 5300*time.Millisecond {
			t.Errorf("a death takes %v", got)
		}
		s.t.state.Total = 12
		s.must(b, M{"t": "owe"})
		if got := beat(); got != 1400*time.Millisecond {
			t.Errorf("turning it down takes %v", got)
		}
		s.must(b, M{"t": "choose", "target": "s3"})
		if got := beat(); got != 1200*time.Millisecond {
			t.Errorf("choosing takes %v", got)
		}
		s.room.Close()
	})
}

func TestAFullTableDoesNotWaitForWatchers(t *testing.T) {
	s := open(t)
	all := []*client.ClientMock{}
	for i := range maxPlayers {
		c, _, _ := s.join(fmt.Sprint("p", i), "")
		all = append(all, c)
	}
	late, _, _ := s.join("late", "")
	s.must(all[0], M{"t": "bet", "target": "s2", "amount": 5})
	s.ready(all...)
	s.phase("lobby", 0) // for the answer, not for late
	s.must(all[1], M{"t": "answer", "bet": s.t.extras.Bets[0].ID, "yes": true})
	s.phase("playing", 1)

	// Nobody leaves, so there is no seat to wait for.
	finish := func() {
		for _, c := range all[:maxPlayers-1] {
			s.die(c)
		}
	}
	finish()
	s.phase("over", 1)
	s.ready(all...)
	s.phase("playing", 2)
	if s.t.seats[late.ID()] != "" {
		t.Fatal("late sat down at a full table")
	}

	// The last one who is missing leaves: the watcher gets that seat before the next round.
	finish()
	s.phase("over", 2)
	s.ready(all[:maxPlayers-1]...)
	s.g.OnClientLeave(all[maxPlayers-1], s.room)
	s.phase("over", 2)
	s.g.tick(s.room, s.t, time.Now().Add(time.Second))
	s.phase("lobby", 2)
	if s.t.seats[late.ID()] == "" {
		t.Fatal("no seat for late")
	}
	s.ready(late)
	s.phase("playing", 3)
}
