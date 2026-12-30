package owe_drahn_2

import (
	"testing"
	"testing/synctest"
	"time"

	"gameserver/internal/client"
	"gameserver/internal/game"
	"gameserver/internal/interfaces"
	"gameserver/internal/room"
)

// bot seats one the way the server does.
func (s *seated) bot(id string) interfaces.Client {
	s.Helper()
	b := client.NewBotClient(id, nil)
	if err := s.room.Join(b); err != nil {
		s.Fatal(err)
	}
	s.g.OnClientJoin(b, s.room, interfaces.CreateRoomOptions{PlayerName: id})
	return b
}

// thinks tells how long whoever is on turn has once the screens are done.
func (s *seated) thinks() time.Duration { return s.t.turnAt.Sub(s.t.turnFrom) }

func TestHowLongATurnTakes(t *testing.T) {
	s := open(t)
	a, _, _ := s.join("a", "")
	b, _, _ := s.join("b", "")
	s.bot("bot")
	s.must(a, M{"t": "ready", "ready": true})
	s.must(b, M{"t": "ready", "ready": true})
	if got := s.thinks(); got != 45*time.Second {
		t.Errorf("a person has %v", got)
	}
	s.room.Leave(b)
	s.g.tick(s.room, s.t, time.Now())
	s.must(a, M{"t": "roll"})
	if got := s.thinks(); *s.t.state.Turn != "s2" || got != 6*time.Second {
		t.Errorf("%s is away and the table waits %v", *s.t.state.Turn, got)
	}
	s.g.tick(s.room, s.t, s.t.turnAt.Add(time.Millisecond))
	if got := s.thinks(); *s.t.state.Turn != "s3" || got < 700*time.Millisecond || got > 1600*time.Millisecond {
		t.Errorf("%s is a bot and thinks for %v", *s.t.state.Turn, got)
	}
}

func TestDroppingLateLeavesTimeToComeBack(t *testing.T) {
	s, a, _, _ := playing(t)
	s.room.Leave(a)
	late := s.t.turnFrom.Add(20 * time.Second)
	s.t.state.player("s1").Connected = false
	s.g.setClock(s.t, Action{Type: "connection", ID: "s1"}, nil, late, 0)
	if want := late.Add(awayTime); s.t.turnAt != want {
		t.Fatalf("want %v, got %v", want, s.t.turnAt)
	}
}

func TestTheResultStaysAndTheNextRoundCanStart(t *testing.T) {
	s, a, b, c := playing(t)
	s.die(a)
	before := time.Now()
	s.die(b)
	if stays := s.t.resetAt.Sub(before); stays < 9*time.Second {
		t.Fatalf("the result is gone after %v", stays)
	}
	lobby := s.t.resetAt.Add(time.Millisecond)
	s.g.tick(s.room, s.t, lobby)
	for _, x := range []interfaces.Client{a, b, c} {
		s.must(x, M{"t": "ready", "ready": true})
		s.g.tick(s.room, s.t, lobby.Add(time.Second)) // another reset would take the ready back
	}
	if s.t.state.Phase != "playing" || s.t.state.Round != 2 {
		t.Fatalf("no second round: %+v", s.t.state)
	}
	// Everybody pays the stake once per round, and the tally goes on.
	s.die(a)
	s.die(b)
	s.chips(map[string]int{"s1": -10, "s2": -10, "s3": 20})
}

// online is a table with its real clock, for tests in a bubble of fake time.
type online struct {
	*testing.T
	reg  *game.Registry
	room *room.GameRoom
}

func goOnline(t *testing.T) *online {
	o := &online{T: t, reg: game.NewRegistry()}
	o.reg.RegisterGame(NewGame(func() float64 { return 0 }, 1))
	o.room = room.NewRoom(nil, "owedrahn2", nil)
	if err := o.reg.InitializeRoom(t.Context(), o.room, nil); err != nil {
		t.Fatal(err)
	}
	return o
}

func (o *online) join(id, key string) (*client.ClientMock, M) {
	o.Helper()
	c := client.NewClientMock(id)
	options := []byte(`{"key":"` + key + `"}`)
	if err := o.reg.HandleClientJoin(c, o.room, interfaces.CreateRoomOptions{PlayerName: id, Options: options}); err != nil {
		o.Fatal(err)
	}
	return c, last(o.T, c, "welcome")
}

func (o *online) say(c interfaces.Client, data string) {
	o.Helper()
	if err := o.reg.HandleMessage(c, msgType, []byte(data)); err != nil {
		o.Fatal(err)
	}
}

func (o *online) table() State {
	var s State
	_ = o.room.Run(func() error {
		s = o.room.State().(*table).state
		return nil
	})
	return s
}

// alone starts a round for one person with two bots. The person is on turn.
func (o *online) alone() (a *client.ClientMock, key string) {
	o.Helper()
	a, w := o.join("a", "")
	for range 2 {
		if err := o.reg.HandleAddBot(a, o.room); err != nil {
			o.Fatal(err)
		}
	}
	o.say(a, `{"t":"ready","ready":true}`)
	if s := o.table(); s.Phase != "playing" || *s.Turn != "s1" {
		o.Fatalf("want s1 to start, got %+v", s)
	}
	return a, w["key"].(string)
}

func TestARoundWaitsForEverybodyToComeBack(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		o := goOnline(t)
		a, key := o.alone()
		time.Sleep(20 * time.Second)
		o.room.Leave(a) // the line drops
		time.Sleep(5*time.Minute - time.Second)
		if s := o.table(); o.room.IsClosed() || s.Rolls != 0 {
			t.Fatalf("closed: %v. The table played on for nobody: %+v", o.room.IsClosed(), s)
		}
		back, w := o.join("a2", key)
		if s := w["state"].(State); w["you"] != "s1" || w["key"] != key || s.Phase != "playing" || len(s.Players) != 3 {
			t.Fatalf("want the seat and the round back, got %+v", w)
		}
		// The clock goes on with the rest of the turn.
		time.Sleep(20 * time.Second)
		if s := o.table(); s.Rolls != 0 {
			t.Fatalf("no time was left after coming back: %+v", s)
		}
		time.Sleep(time.Minute)
		if s := o.table(); s.Rolls == 0 {
			t.Fatal("the clock did not go on")
		}
		o.room.Leave(back)
		time.Sleep(5*time.Minute + time.Second)
		if !o.room.IsClosed() {
			t.Fatal("the table waits forever")
		}
	})
}

func TestTheTurnWaitsForWhoeverComesBackSecond(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		o := goOnline(t)
		a, _ := o.join("a", "")
		b, w := o.join("b", "")
		o.say(a, `{"t":"ready","ready":true}`)
		o.say(b, `{"t":"ready","ready":true}`)
		time.Sleep(5 * time.Second)
		o.room.Leave(a) // on turn
		o.room.Leave(b)
		time.Sleep(4 * time.Minute)
		o.join("b2", w["key"].(string))
		time.Sleep(5 * time.Second)
		if s := o.table(); s.Rolls != 0 {
			t.Fatalf("the table played for a before a could come back: %+v", s)
		}
		time.Sleep(5 * time.Second)
		if s := o.table(); s.Rolls == 0 {
			t.Fatal("the table still waits for a")
		}
		o.room.Close()
		time.Sleep(time.Second)
	})
}

func TestTimeOfAnEmptyLobbyDoesNotCostASeat(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		o := goOnline(t)
		a, _ := o.join("a", "")
		b, w := o.join("b", "")
		o.room.Leave(a)
		time.Sleep(10 * time.Second)
		o.room.Leave(b)
		time.Sleep(25 * time.Second)
		o.join("b2", w["key"].(string))
		time.Sleep(5 * time.Second)
		if n := len(o.table().Players); n != 2 {
			t.Fatal("a lost the seat while nobody was there to need it")
		}
		time.Sleep(10 * time.Second)
		if n := len(o.table().Players); n != 1 {
			t.Fatal("a keeps a seat in the lobby forever")
		}
		o.room.Close()
		time.Sleep(time.Second)
	})
}

func TestOtherEmptyTablesCloseSoon(t *testing.T) {
	for name, empty := range map[string]func(o *online){
		"lobby": func(o *online) {
			a, _ := o.join("a", "")
			o.room.Leave(a)
		},
		"nobody left who could come back": func(o *online) {
			a, _ := o.alone()
			if err := o.reg.HandleClientLeave(a, o.room); err != nil {
				o.Fatal(err)
			}
			o.room.Leave(a)
		},
		"round is over": func(o *online) {
			a, _ := o.join("a", "")
			b, _ := o.join("b", "")
			o.say(a, `{"t":"ready","ready":true}`)
			o.say(b, `{"t":"ready","ready":true}`)
			if err := o.reg.HandleClientLeave(b, o.room); err != nil {
				o.Fatal(err)
			}
			o.room.Leave(b)
			o.room.Leave(a)
		},
	} {
		t.Run(name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				o := goOnline(t)
				empty(o)
				time.Sleep(29 * time.Second)
				if o.room.IsClosed() {
					t.Fatal("closed too early")
				}
				time.Sleep(2 * time.Second)
				if !o.room.IsClosed() {
					t.Fatal("still open")
				}
				time.Sleep(time.Second) // the clock ends with its room
			})
		})
	}
}
