package main

import (
	"encoding/json"
	"maps"
	"slices"
	"testing"
	"time"

	"gameserver/games/owe_drahn_2"
	"gameserver/internal/playtest"

	"github.com/gorilla/websocket"
)

// TestOweDrahn2Playthrough plays two rounds of the online table over real websockets, with the messages of the browser.
// Its dice always show a 1, so every run is the same. Only bots and animations are faster than in reality.
func TestOweDrahn2Playthrough(t *testing.T) {
	srv := startTestServer(t, owe_drahn_2.NewGame(func() float64 { return 0 }, 200))
	g := &od2Game{T: t, url: srv.url, news: make(chan od2News, 1024), chips: map[string]int{}}

	anna, ben := g.sit("Anna"), g.sit("Ben")
	anna.send("add_bot", nil)
	g.until("a bot sits down", func() bool { return len(anna.State.Players) == 3 && len(ben.State.Players) == 3 })
	if bot := anna.State.Players[2]; !bot.Bot || !bot.Ready {
		t.Fatalf("want a bot that is ready, got %+v", bot)
	}

	// A new stake takes back what Anna agreed to. Then a bet, which has to be made before the round.
	anna.say(od2{"t": "ready", "ready": true})
	g.until("Anna is ready", func() bool { return ben.player(anna).Ready })
	ben.say(od2{"t": "stake", "amount": 10})
	g.until("the stake is 10 and Anna has to agree again", func() bool {
		return anna.Extras.Stake == 10 && !anna.player(anna).Ready
	})
	ben.say(od2{"t": "bet", "target": anna.You, "amount": 5})
	g.until("Anna is asked", func() bool { return len(anna.Extras.Bets) == 1 })
	anna.say(od2{"t": "answer", "bet": anna.Extras.Bets[0].ID, "yes": true})
	g.until("the bet is on", func() bool { return len(ben.Extras.Bets) == 1 && ben.Extras.Bets[0].Status == "on" })

	g.playing = true
	anna.say(od2{"t": "ready", "ready": true})
	ben.say(od2{"t": "ready", "ready": true})
	g.until("the round starts", func() bool { return ben.State.Phase == "playing" })

	// Ben loses the line after two rolls. The game goes on until he is back on his seat.
	g.until("Ben rolls twice", func() bool { return ben.rolls == 2 })
	ben.conn.Close()
	g.until("the others see that Ben is away", func() bool { return !anna.player(ben).Connected })
	seat, key := ben.You, ben.Key
	g.connect(ben)
	g.until("Ben has his seat and the round back", func() bool {
		return ben.You == seat && ben.Key == key && ben.State.Phase == "playing" && anna.player(ben).Connected
	})
	zoe := g.sit("Zoe")
	if zoe.You != "" || len(zoe.State.Players) != 3 {
		t.Fatalf("Zoe came too late for this round, but sits on %q", zoe.You)
	}

	g.until("the first round is over", func() bool { return g.rounds == 1 })
	if !g.turnedDown {
		t.Error("nobody turned it down")
	}
	g.until("the second round starts with Zoe", func() bool {
		return zoe.State.Phase == "playing" && zoe.State.Round == 2 && len(zoe.State.Players) == 4 && zoe.You != ""
	})
	g.until("the second round is over", func() bool { return g.rounds == 2 })
	g.until("everybody has seen it", func() bool {
		return anna.State.Phase != "playing" && ben.State.Phase != "playing" && zoe.State.Phase != "playing"
	})
	wins := 0
	for _, p := range anna.State.Players {
		wins += p.Wins
	}
	if wins != 2 {
		t.Errorf("want two wins, got %+v", anna.State.Players)
	}
}

type od2 map[string]any

// od2View is what a browser knows about the table.
type od2View struct {
	You, Key string
	State    struct {
		Phase    string
		Turn     string
		Winner   string
		Total    int
		Round    int
		Choosing bool
		Players  []od2Seat
	}
	Extras od2Extras
}

type od2Seat struct {
	ID, Name              string
	Lives, Wins           int
	Bot, Ready, Connected bool
}

type od2Extras struct {
	Stake int
	Chips map[string]int
	Bets  []struct{ ID, From, To, Status string }
}

type od2Player struct {
	od2View
	g     *od2Game
	name  string
	conn  *websocket.Conn
	rolls int
}

type od2News struct {
	p    *od2Player
	conn *websocket.Conn // of a player who came back, the old one may still have news
	m    playtest.Message
}

type od2Game struct {
	*testing.T
	url        string
	news       chan od2News
	first      *od2Player // the one whose updates are checked
	playing    bool       // people get ready and make their moves
	turnedDown bool
	rounds     int
	fallen     []string       // in this round
	seats      []string       // in this round
	chips      map[string]int // what everybody should have
}

// sit joins the table as somebody new.
func (g *od2Game) sit(name string) *od2Player {
	g.Helper()
	p := &od2Player{g: g, name: name}
	if g.first == nil {
		g.first = p
	}
	g.connect(p)
	g.until(name+" is welcome", func() bool { return p.State.Phase != "" })
	return p
}

// connect joins with the key to a seat, if there is one.
func (g *od2Game) connect(p *od2Player) {
	g.Helper()
	conn, _, err := websocket.DefaultDialer.Dial(g.url+"?game=owedrahn2", nil)
	if err != nil {
		g.Fatal(err)
	}
	g.Cleanup(func() { conn.Close() })
	key := p.Key
	p.conn, p.od2View = conn, od2View{}
	go func() {
		for {
			var batch []playtest.Message
			if conn.ReadJSON(&batch) != nil {
				return
			}
			for _, m := range batch {
				g.news <- od2News{p, conn, m}
			}
		}
	}()
	p.send("join_room", od2{
		"gameType": "owedrahn2", "roomId": "od2-test", "playerName": p.name, "options": od2{"key": key},
	})
}

func (p *od2Player) send(kind string, data any) {
	p.g.Helper()
	if err := p.conn.WriteJSON(od2{"type": kind, "data": data}); err != nil {
		p.g.Fatalf("%s could not send %s: %v", p.name, kind, err)
	}
}

func (p *od2Player) say(m od2) { p.send("od2", m) }

func (v *od2View) seat(id string) od2Seat {
	if i := slices.IndexFunc(v.State.Players, func(s od2Seat) bool { return s.ID == id }); i >= 0 {
		return v.State.Players[i]
	}
	return od2Seat{}
}

// player is how p sees somebody.
func (p *od2Player) player(who *od2Player) od2Seat {
	i := slices.IndexFunc(p.State.Players, func(s od2Seat) bool { return s.Name == who.name })
	return p.State.Players[i]
}

// until handles news until something is true.
func (g *od2Game) until(what string, done func() bool) {
	g.Helper()
	timeout := time.After(20 * time.Second)
	for !done() {
		select {
		case n := <-g.news:
			if n.conn == n.p.conn {
				g.hear(n.p, n.m)
			}
		case <-timeout:
			g.Fatalf("this did not happen: %s. Anna sees %+v", what, g.first.od2View)
		}
	}
	g.Log(what)
}

func (g *od2Game) hear(p *od2Player, m playtest.Message) {
	g.Helper()
	if !m.Success {
		g.Fatalf("%s got %s: %s", p.name, m.Type, m.Error)
	}
	if m.Type != "od2" {
		return
	}
	var kind struct{ T string }
	if err := json.Unmarshal(m.Data, &kind); err != nil {
		g.Fatal(err)
	}
	switch kind.T {
	case "welcome":
		p.od2View = od2View{}
		if err := json.Unmarshal(m.Data, &p.od2View); err != nil {
			g.Fatal(err)
		}
		g.act(p, true, p.You != "" && p.State.Phase == "lobby")
	case "extras":
		var x struct{ Extras od2Extras }
		if err := json.Unmarshal(m.Data, &x); err != nil {
			g.Fatal(err)
		}
		p.Extras = x.Extras
	case "update":
		g.update(p, m.Data)
	}
}

func (g *od2Game) update(p *od2Player, data []byte) {
	g.Helper()
	var u struct {
		od2View
		Events []struct {
			Type, ID, Winner string
			Total            int
			Bust             bool
		}
		DeadlineIn *int64
		Extras     []struct {
			At     int
			Extras od2Extras
		}
	}
	if err := json.Unmarshal(data, &u); err != nil {
		g.Fatal(err)
	}
	p.State = u.State
	for _, x := range u.Extras {
		p.Extras = x.Extras
	}
	myMove, lobby := false, false
	for _, e := range u.Events {
		switch e.Type {
		case "turn", "owed":
			myMove = true
		case "reset":
			lobby = true
		case "rolled":
			if e.ID == p.You {
				p.rolls++
			}
			if want := e.Total; !e.Bust && p.State.Total != want {
				g.Fatalf("%s sees a count of %d after a roll to %d", p.name, p.State.Total, want)
			}
		}
	}

	// How long the current move may take.
	switch left := u.DeadlineIn; {
	case p.State.Phase != "playing":
		if left != nil {
			g.Fatalf("a countdown of %d ms without a turn", *left)
		}
	case left == nil:
		g.Fatal("nobody can see how much time is left")
	case myMove:
		s := p.seat(p.State.Turn)
		least, most := int64(44_000), int64(46_000)
		if s.Bot {
			least, most = 0, 1000
		} else if !s.Connected {
			least, most = 5000, 7000
		}
		if *left < least || *left > most {
			g.Fatalf("%+v has %d ms", s, *left)
		}
	}

	if p == g.first {
		for _, e := range u.Events {
			switch e.Type {
			case "started":
				g.fallen, g.seats = nil, nil
				for _, s := range p.State.Players {
					g.seats = append(g.seats, s.ID)
				}
			case "died":
				g.fallen = append(g.fallen, e.ID)
			case "over":
				g.pay(p, e.Winner)
			}
		}
	}
	g.act(p, myMove, lobby && p.You != "")
}

// pay checks the chips at the end of a round against what the round was about.
func (g *od2Game) pay(p *od2Player, winner string) {
	g.Helper()
	g.rounds++
	if len(g.fallen) != len(g.seats)-1 || slices.Contains(g.fallen, winner) || p.State.Winner != winner {
		g.Fatalf("%s wins, but %v of %v fell", winner, g.fallen, g.seats)
	}
	for _, s := range g.fallen {
		g.chips[s] -= 10
		g.chips[winner] += 10
	}
	if g.rounds == 1 { // Anna (s1) and Ben (s2) had a bet on who survives longer
		loser := g.fallen[slices.IndexFunc(g.fallen, func(s string) bool { return s == "s1" || s == "s2" })]
		for _, s := range []string{"s1", "s2"} {
			if s == loser {
				g.chips[s] -= 5
			} else {
				g.chips[s] += 5
			}
		}
	}
	if !maps.Equal(p.Extras.Chips, g.chips) {
		g.Fatalf("round %d: want chips %v, got %v", g.rounds, g.chips, p.Extras.Chips)
	}
}

// act makes the move of p. Anna turns the count down once and picks Ben, everybody else just rolls.
func (g *od2Game) act(p *od2Player, myMove, lobby bool) {
	switch {
	case !g.playing:
	case lobby:
		p.say(od2{"t": "ready", "ready": true})
	case !myMove || p.State.Phase != "playing" || p.State.Turn != p.You || p.You == "":
	case p.State.Choosing:
		g.turnedDown = true
		p.say(od2{"t": "choose", "target": "s2"})
	case p == g.first && p.State.Total >= 10 && !g.turnedDown:
		p.say(od2{"t": "owe"})
	default:
		p.say(od2{"t": "roll"})
	}
}
