package owe_drahn_2

import (
	"encoding/json"
	"fmt"
	"maps"
	"testing"
	"time"

	"gameserver/internal/client"
	"gameserver/internal/interfaces"
)

// bet lets one client offer a bet and the other one take it.
func (s *seated) bet(from, to interfaces.Client, amount int) string {
	s.Helper()
	s.must(from, M{"t": "bet", "target": s.t.seats[to.ID()], "amount": amount})
	id := s.t.extras.Bets[len(s.t.extras.Bets)-1].ID
	s.must(to, M{"t": "answer", "bet": id, "yes": true})
	return id
}

func (s *seated) chips(want map[string]int) {
	s.Helper()
	got := maps.Clone(s.t.extras.Chips)
	maps.DeleteFunc(got, func(_ string, n int) bool { return n == 0 })
	if !maps.Equal(got, want) {
		s.Fatalf("want chips %v, got %v", want, got)
	}
}

// die makes whoever is on turn roll a 1 at 15.
func (s *seated) die(c interfaces.Client) {
	s.Helper()
	s.t.state.Total = limit
	s.must(c, M{"t": "roll"})
}

func (s *seated) status(want string) {
	s.Helper()
	if got := s.t.extras.Bets[0].Status; got != want {
		s.Fatalf("want the bet %s, got %s", want, got)
	}
}

func TestWhoeverSurvivesLongerGetsTheChips(t *testing.T) {
	s, a, b, c := playing(t, func(s *seated, a, b, _ interfaces.Client) { s.bet(b, a, 10) })
	s.die(a)
	s.status("won")
	s.chips(map[string]int{"s1": -10, "s2": 10})
	// The screens learn about it together with the death, not before.
	u := last(t, c, "update")
	paid := u["extras"].([]moment)
	if e := u["events"].([]Event)[paid[0].At]; e.kind() != "died" || paid[0].Extras.Chips["s2"] != 10 {
		t.Fatalf("paid at %v: %+v", e, paid)
	}
	// The winner's own death later changes nothing about the bet. Then the last one takes the stakes.
	s.die(b)
	s.chips(map[string]int{"s1": -15, "s2": 5, "s3": 10})
	s.g.tick(s.room, s.t, s.t.resetAt.Add(time.Millisecond))
	if len(s.t.extras.Bets) != 0 {
		t.Fatalf("bets survived the reset: %+v", s.t.extras.Bets)
	}
}

func TestWalkingOutCostsTheBetAndTheStake(t *testing.T) {
	s, a, b, _ := playing(t, func(s *seated, a, b, _ interfaces.Client) { s.bet(a, b, 5) })
	s.g.OnClientLeave(a, s.room)
	s.status("lost")
	s.chips(map[string]int{"s2": 5})
	s.die(b)
	s.chips(map[string]int{"s3": 10}) // s2 won 5 and lost 5
}

func TestLeavingTheLobbyCallsBetsOff(t *testing.T) {
	s := open(t)
	a, _, _ := s.join("a", "")
	b, _, _ := s.join("b", "")
	s.bet(a, b, 5)
	s.g.OnClientLeave(b, s.room)
	s.status("void")
	s.chips(map[string]int{})
}

func TestBetRules(t *testing.T) {
	s := open(t)
	a, _, _ := s.join("a", "")
	b, _, _ := s.join("b", "")
	c, _, _ := s.join("c", "")
	refuse := func(c interfaces.Client, why string, m M) {
		t.Helper()
		if s.say(c, m) == nil {
			t.Errorf("allowed: %s", why)
		}
	}
	refuse(a, "a bet against yourself", M{"t": "bet", "target": "s1", "amount": 5})
	refuse(a, "a bet against nobody", M{"t": "bet", "target": "s9", "amount": 5})
	refuse(a, "a negative bet", M{"t": "bet", "target": "s2", "amount": -5})
	refuse(a, "a bet of any size", M{"t": "bet", "target": "s2", "amount": 1_000_000})
	s.must(a, M{"t": "bet", "target": "s2", "amount": 5})
	id := s.t.extras.Bets[0].ID
	refuse(a, "two questions at once", M{"t": "bet", "target": "s3", "amount": 5})
	refuse(b, "two bets for one pair", M{"t": "bet", "target": "s1", "amount": 5})
	refuse(c, "answering for somebody else", M{"t": "answer", "bet": id, "yes": true})
	refuse(a, "saying yes to yourself", M{"t": "answer", "bet": id, "yes": true})
	refuse(b, "taking back somebody else's", M{"t": "cancel", "bet": id})
	s.must(b, M{"t": "answer", "bet": id, "yes": true})
	refuse(a, "taking back a running bet", M{"t": "cancel", "bet": id})
}

func TestTwoWaysOutOfAnOffer(t *testing.T) {
	s, a, _, _ := playing(t, func(s *seated, a, b, _ interfaces.Client) {
		s.must(a, M{"t": "bet", "target": "s2", "amount": 10})
		s.must(b, M{"t": "answer", "bet": s.t.extras.Bets[0].ID, "yes": false})
		s.status("declined")
		s.must(a, M{"t": "bet", "target": "s2", "amount": 10})
		s.must(a, M{"t": "cancel", "bet": s.t.extras.Bets[1].ID})
		if len(s.t.extras.Bets) != 1 {
			t.Fatalf("the offer is still there: %+v", s.t.extras.Bets)
		}
	})
	s.die(a)
	s.chips(map[string]int{})
}

func TestBetsCloseWhenTheRoundStarts(t *testing.T) {
	s := open(t)
	a, _, _ := s.join("a", "")
	b, _, _ := s.join("b", "")
	c, _, _ := s.join("c", "")
	s.bet(a, b, 5)
	s.must(b, M{"t": "bet", "target": "s3", "amount": 5})
	s.ready(a, b, c)
	s.g.tick(s.room, s.t, time.Now().Add(answerTime+time.Second))
	s.phase("playing", 1)
	if on, open := s.t.extras.Bets[0].Status, s.t.extras.Bets[1].Status; on != "on" || open != "void" {
		t.Fatalf("want the taken bet on and the open one off, got %s and %s", on, open)
	}
	if u := last(t, c, "update"); len(u["extras"].([]moment)) != 1 {
		t.Fatal("the screens were not told")
	}
	for why, err := range map[string]error{
		"a new bet":   s.say(a, M{"t": "bet", "target": "s3", "amount": 5}),
		"a late yes":  s.say(c, M{"t": "answer", "bet": "bet2", "yes": true}),
		"a new stake": s.say(b, M{"t": "stake", "amount": 10}),
	} {
		if err == nil {
			t.Errorf("allowed during the round: %s", why)
		}
	}
}

func TestStakeIsSetInTheLobby(t *testing.T) {
	s := open(t)
	a, _, _ := s.join("a", "")
	b, _, _ := s.join("b", "")
	s.must(a, M{"t": "stake", "amount": 25})
	if x := last(t, b, "extras")["extras"].(Extras); x.Stake != 25 {
		t.Fatalf("b sees a stake of %d", x.Stake)
	}
	for _, n := range []int{-25, 3, 1_000_000} {
		if s.say(a, M{"t": "stake", "amount": n}) == nil {
			t.Errorf("a stake of %d", n)
		}
	}
}

func TestANewStakeNeedsEverybodyToAgreeAgain(t *testing.T) {
	s := open(t)
	a, _, _ := s.join("a", "")
	b, _, _ := s.join("b", "")
	s.bot("bot")
	s.must(a, M{"t": "ready", "ready": true})
	s.must(b, M{"t": "stake", "amount": 5}) // what it was
	if !s.t.state.player("s1").Ready {
		t.Fatal("nothing changed, but a has to agree again")
	}
	s.must(b, M{"t": "stake", "amount": 50})
	if u := last(t, a, "update"); u["state"].(State).Players[0].Ready || !u["state"].(State).Players[2].Ready {
		t.Fatalf("want only a to agree again: %+v", u["state"])
	}
	s.must(b, M{"t": "ready", "ready": true})
	if s.t.state.Phase != "lobby" {
		t.Fatal("the round started at a stake that a did not agree to")
	}
	s.must(a, M{"t": "ready", "ready": true})
	if s.t.state.Phase != "playing" {
		t.Fatal("everybody agreed, but the round did not start")
	}
}

func TestPayoutsComeOneByOne(t *testing.T) {
	s, a, b, c := playing(t, func(s *seated, _, b, c interfaces.Client) { s.bet(b, c, 10) })
	s.die(a)
	s.die(b) // decides the bet and the round
	paid := last(t, c, "update")["extras"].([]moment)
	if len(paid) != 2 || paid[0].Extras.Chips["s3"] != 10 || paid[1].Extras.Chips["s3"] != 20 {
		t.Fatalf("want 10 with the death and 20 with the victory, got %+v", paid)
	}
}

func TestBotsAnswerBets(t *testing.T) {
	s := open(t)
	a, _, _ := s.join("a", "")
	bot := client.NewBotClient("bot", nil)
	if err := s.room.Join(bot); err != nil {
		t.Fatal(err)
	}
	s.g.OnClientJoin(bot, s.room, interfaces.CreateRoomOptions{PlayerName: "Resi"})
	now := time.Now()
	s.must(a, M{"t": "bet", "target": "s2", "amount": 5})
	s.g.tick(s.room, s.t, now)
	s.status("open")
	s.g.tick(s.room, s.t, now.Add(botThinks+botThinksMax+time.Second))
	s.status("on")
}

func TestWatchersGetASeatForTheNextRound(t *testing.T) {
	s, a, b, _ := playing(t)
	late, seat, _ := s.join("late", "")
	if seat != "" {
		t.Fatalf("seated in the middle of a round on %q", seat)
	}
	gone, _, _ := s.join("gone", "")
	s.room.Leave(gone)
	s.die(a)
	s.die(b)
	if s.t.state.Phase != "over" {
		t.Fatalf("want over, got %s", s.t.state.Phase)
	}
	s.g.tick(s.room, s.t, s.t.resetAt.Add(time.Millisecond))
	w := last(t, late, "welcome")
	if w["you"] == "" || w["key"] == nil || len(s.t.state.Players) != 4 {
		t.Fatalf("want a seat for the watcher and none for who left, got %v in %+v", w["you"], s.t.state.Players)
	}
	s.must(late, M{"t": "ready", "ready": true})
}

func TestWatchersQueueForAFullTable(t *testing.T) {
	s := open(t)
	first, _, _ := s.join("p0", "")
	for i := range maxPlayers - 1 {
		s.join(fmt.Sprint("p", i+1), "")
	}
	x, _, _ := s.join("x", "")
	y, _, _ := s.join("y", "")
	s.g.tick(s.room, s.t, time.Now())
	if seat := s.t.seats[x.ID()]; seat != "" {
		t.Fatalf("x sat down on %s at a full table", seat)
	}
	s.g.OnClientLeave(first, s.room)
	s.g.tick(s.room, s.t, time.Now())
	if s.t.seats[x.ID()] == "" || s.t.seats[y.ID()] != "" || len(s.t.state.Players) != maxPlayers {
		t.Fatalf("want the free seat for x, who came first: x %q, y %q", s.t.seats[x.ID()], s.t.seats[y.ID()])
	}
}

func TestFacesTravelWithTheJoin(t *testing.T) {
	s := open(t)
	c := client.NewClientMock("a")
	if err := s.room.Join(c); err != nil {
		t.Fatal(err)
	}
	options, _ := json.Marshal(M{"look": 5})
	s.g.OnClientJoin(c, s.room, interfaces.CreateRoomOptions{PlayerName: "Resi", Options: options})
	if p := s.t.state.Players[0]; p.Look != 5 || p.Name != "Resi" {
		t.Fatalf("got %+v", p)
	}
}

func TestThePlaceIsPickedInTheLobby(t *testing.T) {
	s := open(t)
	a, _, _ := s.join("a", "")
	b, _, _ := s.join("b", "")
	s.must(a, M{"t": "ready", "ready": true})
	s.must(b, M{"t": "place", "place": "club"})
	if x := last(t, a, "extras")["extras"].(Extras); x.Place != "club" {
		t.Fatalf("a sees %q", x.Place)
	}
	if !s.t.state.player("s1").Ready {
		t.Error("another place costs nothing, so nobody has to agree again")
	}
	late, _, _ := s.join("late", "")
	if x := last(t, late, "welcome")["extras"].(Extras); x.Place != "club" {
		t.Errorf("whoever comes later sees %q", x.Place)
	}
	for _, id := range []string{"Club", "a b", "<b>", "../bar", "abcdefghijklmnopq"} {
		if s.say(a, M{"t": "place", "place": id}) == nil {
			t.Errorf("a place called %q", id)
		}
	}
	s.must(a, M{"t": "place", "place": ""})
	if s.t.extras.Place != "" {
		t.Error("the choice cannot be taken back")
	}
	s.must(b, M{"t": "ready", "ready": true})
	s.must(late, M{"t": "ready", "ready": true})
	if s.say(a, M{"t": "place", "place": "bar"}) == nil {
		t.Error("the table moved in the middle of a round")
	}
}
