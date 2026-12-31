package owe_drahn_2

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"gameserver/internal/client"
	"gameserver/internal/game"
	"gameserver/internal/interfaces"
	"gameserver/internal/room"
)

// seated opens a table without its background clock, so the tests decide what time it is.
type seated struct {
	*testing.T
	g    *Game
	room *room.GameRoom
	t    *table
}

func open(t *testing.T) *seated {
	s := &seated{T: t, g: NewGame(func() float64 { return 0 }, 1), room: room.NewRoom(nil, "owedrahn2", nil), t: newTable()}
	s.room.SetState(s.t)
	s.t.ticking = true
	return s
}

// join lets a client in the way the server does, and returns its seat and key.
func (s *seated) join(id, key string) (c *client.ClientMock, seat, newKey string) {
	s.Helper()
	c = client.NewClientMock(id)
	if err := s.room.Join(c); err != nil {
		s.Fatal(err)
	}
	options, _ := json.Marshal(M{"key": key})
	s.g.OnClientJoin(c, s.room, interfaces.CreateRoomOptions{PlayerName: id, Options: options})
	w := last(s.T, c, "welcome")
	newKey, _ = w["key"].(string)
	return c, w["you"].(string), newKey
}

func (s *seated) say(c interfaces.Client, m M) error {
	data, _ := json.Marshal(m)
	return s.g.HandleMessage(c, s.room, msgType, data)
}

func (s *seated) must(c interfaces.Client, m M) {
	s.Helper()
	if err := s.say(c, m); err != nil {
		s.Fatal(err)
	}
}

func messages(c *client.ClientMock, kind string) []M {
	out := []M{}
	for _, r := range c.GetSentMessages() {
		if m, ok := r.Data.(M); ok && m["t"] == kind {
			out = append(out, m)
		}
	}
	return out
}

func last(t *testing.T, c *client.ClientMock, kind string) M {
	t.Helper()
	all := messages(c, kind)
	if len(all) == 0 {
		t.Fatalf("%s got no %s", c.ID(), kind)
	}
	return all[len(all)-1]
}

// playing seats three people, a, b and c, lets them do something in the lobby, and starts. The rng makes a go first and every roll a 1.
func playing(t *testing.T, lobby ...func(s *seated, a, b, c interfaces.Client)) (s *seated, a, b, c *client.ClientMock) {
	s = open(t)
	a, _, _ = s.join("a", "")
	b, _, _ = s.join("b", "")
	c, _, _ = s.join("c", "")
	for _, do := range lobby {
		do(s, a, b, c)
	}
	for _, x := range []*client.ClientMock{a, b, c} {
		s.must(x, M{"t": "ready", "ready": true})
	}
	if s.t.state.Phase != "playing" || *s.t.state.Turn != "s1" {
		t.Fatalf("want s1 to start, got %+v", s.t.state)
	}
	return
}

func TestKeyGivesTheSeatBack(t *testing.T) {
	s, a, _, _ := playing(t)
	key := last(t, a, "welcome")["key"].(string)
	s.room.Leave(a)
	s.g.tick(s.room, s.t, time.Now())
	if s.t.state.player("s1").Connected {
		t.Fatal("s1 should be away")
	}
	back, seat, again := s.join("a2", key)
	if seat != "s1" || again != key || !s.t.state.player("s1").Connected || len(s.t.state.Players) != 3 {
		t.Fatalf("want s1 back, got %q in %+v", seat, s.t.state)
	}
	if err := s.say(a, M{"t": "roll"}); err == nil {
		t.Fatal("the old connection still plays")
	}
	s.must(back, M{"t": "roll"})
}

func TestNobodyElseGetsTheSeat(t *testing.T) {
	s, a, b, _ := playing(t)
	key := last(t, a, "welcome")["key"].(string)
	for _, r := range b.GetSentMessages() {
		if raw, _ := json.Marshal(r); strings.Contains(string(raw), key) {
			t.Fatalf("b was told a's key: %s", raw)
		}
	}
	s.room.Leave(a)
	// The client id is public, so it must not be enough.
	thief := client.NewClientMock("thief")
	if err := s.room.Join(thief); err != nil {
		t.Fatal(err)
	}
	if err := s.g.OnClientReconnect(thief, s.room, "a"); err == nil {
		t.Fatal("a client id gave the seat away")
	}
	if _, in := s.room.Clients()["thief"]; in || thief.Room() != nil {
		t.Fatal("a refused client has to be out of the room, or it cannot join")
	}
	if _, seat, k := s.join("guesser", "wrong"); seat != "" || k != "" {
		t.Fatalf("a wrong key sat down on %q", seat)
	}
	if s.t.seats["a"] != "s1" {
		t.Fatalf("a lost the seat: %v", s.t.seats)
	}
}

func TestWatchersCannotAct(t *testing.T) {
	s := open(t)
	for i := range maxPlayers {
		s.join(fmt.Sprint("p", i), "")
	}
	ninth, seat, _ := s.join("ninth", "")
	if seat != "" {
		t.Fatalf("a full table seated %q", seat)
	}
	for _, kind := range []string{"ready", "roll", "removeBot", "signal", "stake", "bet", "answer", "cancel"} {
		if err := s.say(ninth, M{"t": kind}); err == nil {
			t.Errorf("a watcher could %s", kind)
		}
	}
	if _, _, err := s.g.OnBotAdd(ninth, s.room, nil); err == nil {
		t.Error("a watcher could add a bot")
	}
}

func TestDroppedPlayerLeavesOnlyTheLobby(t *testing.T) {
	s := open(t)
	a, _, key := s.join("a", "")
	s.join("b", "")
	now := time.Now()
	s.room.Leave(a)
	s.g.tick(s.room, s.t, now)
	s.g.tick(s.room, s.t, now.Add(lobbyGrace))
	if p := s.t.state.player("s1"); p == nil || p.Connected {
		t.Fatalf("want s1 away but seated, got %+v", p)
	}
	s.g.tick(s.room, s.t, now.Add(lobbyGrace+time.Second))
	if s.t.state.player("s1") != nil {
		t.Fatal("s1 still sits in the lobby")
	}
	if _, seat, _ := s.join("a2", key); seat != "s3" {
		t.Fatalf("an expired key should seat a new player, got %q", seat)
	}

	s, a, _, _ = playing(t)
	s.room.Leave(a)
	s.t.turnAt = time.Time{}
	s.g.tick(s.room, s.t, now)
	s.t.turnAt = time.Time{}
	s.g.tick(s.room, s.t, now.Add(time.Hour))
	if s.t.state.player("s1") == nil {
		t.Fatal("s1 lost the seat in the middle of a round")
	}
}

func TestClockPlaysAndResets(t *testing.T) {
	s, a, _, _ := playing(t)
	s.g.tick(s.room, s.t, s.t.turnAt.Add(-time.Millisecond))
	if s.t.state.Rolls != 0 {
		t.Fatal("the clock played too early")
	}
	s.g.tick(s.room, s.t, s.t.turnAt.Add(time.Millisecond))
	if s.t.state.Rolls != 1 || *s.t.state.Turn != "s2" {
		t.Fatalf("the clock did not play for s1: %+v", s.t.state)
	}
	s.g.OnClientLeave(a, s.room)
	for i := 0; s.t.state.Phase == "playing"; i++ {
		if i > 1000 {
			t.Fatal("endless game")
		}
		s.g.tick(s.room, s.t, s.t.turnAt.Add(time.Millisecond))
	}
	s.g.tick(s.room, s.t, s.t.resetAt.Add(-time.Millisecond))
	if s.t.state.Phase != "over" {
		t.Fatalf("want over, got %s", s.t.state.Phase)
	}
	s.g.tick(s.room, s.t, s.t.resetAt.Add(time.Millisecond))
	if s.t.state.Phase != "lobby" || !s.t.turnAt.IsZero() {
		t.Fatalf("want a lobby without a clock, got %+v", s.t.state)
	}
}

func TestOthersDoNotTouchTheTurnClock(t *testing.T) {
	s, a, b, c := playing(t)
	s.must(a, M{"t": "roll"})
	from, at := s.t.turnFrom, s.t.turnAt
	s.room.Leave(c)
	s.g.tick(s.room, s.t, time.Now())
	if s.t.state.player("s3").Connected {
		t.Fatal("s3 should be away")
	}
	s.g.OnClientLeave(a, s.room)
	if s.t.turnFrom != from || s.t.turnAt != at {
		t.Fatalf("the clock moved from %v to %v", at, s.t.turnAt)
	}
	// The one on turn drops: less time. Back again: not a second more than before.
	key := last(t, b, "welcome")["key"].(string)
	s.room.Leave(b)
	s.g.tick(s.room, s.t, time.Now())
	if want := from.Add(awayTime); s.t.turnAt != want {
		t.Fatalf("away: want %v, got %v", want, s.t.turnAt)
	}
	s.join("b2", key)
	if s.t.turnAt != at {
		t.Fatalf("back: want %v, got %v", at, s.t.turnAt)
	}
}

func TestTurningItDownAndChoosing(t *testing.T) {
	s, a, b, _ := playing(t)
	s.t.state.Total = 12
	s.must(a, M{"t": "owe"})
	if s.say(b, M{"t": "choose", "target": "s3"}) == nil {
		t.Fatal("b chose for a")
	}
	s.must(a, M{"t": "choose", "target": "s3"})
	u := last(t, b, "update")
	if st := u["state"].(State); *st.Turn != "s3" || st.player("s1").Lives != startLives-1 {
		t.Fatalf("want s3 on turn and a life less for s1, got %+v", st)
	}
	if left := u["deadlineIn"].(int64); left < turnTime.Milliseconds() {
		t.Fatalf("the screens count down from %d ms", left)
	}
}

func TestComingBackShowsTheChips(t *testing.T) {
	s, a, b, _ := playing(t)
	key := last(t, a, "welcome")["key"].(string)
	s.die(a)
	s.die(b)
	s.room.Leave(a)
	back, _, _ := s.join("a2", key)
	if x := last(t, back, "welcome")["extras"].(Extras); x.Chips["s1"] != -startStake || x.Chips["s3"] != 2*startStake {
		t.Fatalf("got %+v", x)
	}
}

func TestPeopleAddBots(t *testing.T) {
	reg := game.NewRegistry()
	RegisterGame(reg)
	r := room.NewRoom(nil, "owedrahn2", nil)
	defer r.Close()
	if err := reg.InitializeRoom(t.Context(), r, nil); err != nil {
		t.Fatal(err)
	}
	a := client.NewClientMock("a")
	if err := reg.HandleClientJoin(a, r, interfaces.CreateRoomOptions{PlayerName: "a"}); err != nil {
		t.Fatal(err)
	}
	for range maxPlayers - 1 {
		if err := reg.HandleAddBot(a, r); err != nil {
			t.Fatal(err)
		}
	}
	if err := reg.HandleAddBot(a, r); err == nil {
		t.Fatal("a bot without a seat")
	}
	names := map[string]bool{}
	for _, p := range last(t, a, "update")["state"].(State).Players {
		names[p.Name] = true
	}
	if len(names) != maxPlayers {
		t.Fatalf("want %d different names, got %v", maxPlayers, names)
	}
}

func TestOneSeatCannotFloodTheTable(t *testing.T) {
	s := open(t)
	a, _, _ := s.join("a", "")
	b, _, _ := s.join("b", "")
	if s.say(a, M{"t": "signal", "kind": "x", "data": strings.Repeat("x", maxSignal)}) == nil {
		t.Error("a signal of any size")
	}
	for _, m := range []M{
		{"t": "stake", "amount": 10}, {"t": "place", "place": "bar"}, {"t": "bet", "target": "s2", "amount": 5}, {"t": "answer"}, {"t": "cancel"}, {"t": "removeBot"},
	} {
		delete(s.t.signals, "s1")
		slow := false
		for range 500 {
			err := s.say(a, m)
			slow = slow || err != nil && err.Error() == "Slow down."
		}
		if !slow {
			t.Errorf("%s is not limited", m["t"])
		}
	}
	if n := len(messages(b, "extras")); n > 3*burst {
		t.Errorf("b got %d updates of the chips", n)
	}
}

func TestSignalsAreLimited(t *testing.T) {
	s := open(t)
	a, _, _ := s.join("a", "")
	b, _, _ := s.join("b", "")
	for range 500 {
		s.must(a, M{"t": "signal", "kind": "hold", "data": 1})
	}
	if n := len(messages(b, "signal")); n < burst || n > 3*burst {
		t.Fatalf("want about %v signals to get through, got %d", burst, n)
	}
	s.must(b, M{"t": "signal", "kind": "wave"})
	if last(t, a, "signal")["kind"] != "wave" {
		t.Fatal("one loud seat silenced another")
	}
	before := len(messages(b, "update"))
	for range 500 {
		_ = s.say(a, M{"t": "ready", "ready": false})
	}
	if n := len(messages(b, "update")) - before; n > 3*burst {
		t.Fatalf("one seat sent the whole table %d updates", n)
	}
	now := time.Now()
	k := &bucket{at: now}
	if k.take(now) || !k.take(now.Add(time.Second)) {
		t.Fatal("the bucket does not refill")
	}
}

func TestPanicInTheClockIsContained(t *testing.T) {
	panics := make(chan struct{}, 8)
	g := NewGame(func() float64 {
		panics <- struct{}{}
		panic("broken dice")
	}, 1)
	r := room.NewRoom(nil, "owedrahn2", nil)
	if err := g.InitializeRoom(t.Context(), r, nil); err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	if err := r.Join(client.NewClientMock("watcher")); err != nil { // the clock stands still while nobody is there
		t.Fatal(err)
	}
	tb := r.State().(*table)
	tb.mu.Lock()
	g.startClock(r, tb)
	first := "s1"
	tb.state.Phase, tb.state.Turn = "playing", &first
	tb.state.Players = []Player{{ID: "s1", Bot: true, Lives: 1}, {ID: "s2", Bot: true, Lives: 1}}
	tb.turnAt = time.Now()
	tb.mu.Unlock()
	played := func(why string) {
		t.Helper()
		select {
		case <-panics:
		case <-time.After(5 * time.Second):
			t.Fatal(why)
		}
	}
	played("the clock never played")
	// Not trying again at once.
	time.Sleep(3 * tickEvery)
	tb.mu.Lock()
	again := len(panics)
	tb.turnAt = time.Now()
	tb.mu.Unlock()
	if again != 0 {
		t.Fatal("the broken move is repeated on every tick")
	}
	played("the panic stopped the clock")
}

func TestClockStartsWithTheFirstClient(t *testing.T) {
	g := NewGame(func() float64 { return 0 }, 1)
	r := room.NewRoom(nil, "owedrahn2", nil)
	defer r.Close()
	if err := g.InitializeRoom(t.Context(), r, nil); err != nil {
		t.Fatal(err)
	}
	tb := r.State().(*table)
	if tb.ticking {
		t.Fatal("a room nobody is in already has a clock")
	}
	c := client.NewClientMock("a")
	if err := r.Join(c); err != nil {
		t.Fatal(err)
	}
	g.OnClientJoin(c, r, interfaces.CreateRoomOptions{PlayerName: "a"})
	tb.mu.Lock()
	defer tb.mu.Unlock()
	if !tb.ticking {
		t.Fatal("no clock after the first client")
	}
}

func TestOnlyBotsCanBeSentHome(t *testing.T) {
	s := open(t)
	a, _, _ := s.join("a", "")
	b, _, _ := s.join("b", "")
	bots := make([]interfaces.Client, 2)
	for i := range bots {
		bots[i] = client.NewBotClient(fmt.Sprint("bot", i), nil)
		if err := s.room.Join(bots[i]); err != nil {
			t.Fatal(err)
		}
		s.g.OnClientJoin(bots[i], s.room, interfaces.CreateRoomOptions{PlayerName: "Bot"})
	}
	s.must(a, M{"t": "removeBot", "target": "s2"})
	if len(s.t.state.Players) != 4 {
		t.Fatal("a player could send another one home")
	}
	s.must(a, M{"t": "removeBot", "target": "s3"})
	if s.t.state.player("s3") != nil || s.t.state.player("s4") == nil || s.room.Clients()["bot0"] != nil {
		t.Fatalf("want only s3 gone, got %+v", s.t.state.Players)
	}
	s.must(a, M{"t": "ready", "ready": true})
	s.must(b, M{"t": "ready", "ready": true})
	if err := s.say(a, M{"t": "removeBot"}); err == nil || s.t.state.player("s4") == nil {
		t.Fatal("a bot was sent home during the round")
	}
}
