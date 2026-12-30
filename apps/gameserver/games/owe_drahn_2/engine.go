// Package owe_drahn_2 is the online table for apps/owe-drahn-2.
//
// The rules live twice: here, and in apps/owe-drahn-2/src/game/engine.ts for solo play and the labs.
// testdata/golden.json is written by the TypeScript side and replayed by engine_test.go, so they cannot drift.
package owe_drahn_2

import (
	"errors"
	"math"
	"slices"
	"strings"
	"unicode"
)

const (
	limit      = 15
	oweMin     = 10
	startLives = 6
	maxPlayers = 30 // Best with fewer than 10. This only keeps a table from growing without end.
)

// Throw is how a player threw the die. It is replayed on every screen and never affects the result.
type Throw struct {
	Angle float64 `json:"angle"`
	Power float64 `json:"power"`
	Spin  float64 `json:"spin"`
}

type Player struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Bot       bool   `json:"bot"`
	Connected bool   `json:"connected"`
	Look      int    `json:"look"`
	Lives     int    `json:"lives"`
	Ready     bool   `json:"ready"`
	Wins      int    `json:"wins"`
}

type State struct {
	Phase    string   `json:"phase"` // lobby | playing | over
	Players  []Player `json:"players"`
	Total    int      `json:"total"`
	Turn     *string  `json:"turn"`
	Choosing bool     `json:"choosing"`
	Winner   *string  `json:"winner"`
	Round    int      `json:"round"`
	Rolls    int      `json:"rolls"`
}

type Action struct {
	Type      string `json:"type"`
	ID        string `json:"id"`
	Name      string `json:"name"`
	Bot       bool   `json:"bot"`
	Look      *int   `json:"look"`
	Connected bool   `json:"connected"`
	Ready     bool   `json:"ready"`
	Target    string `json:"target"`
	Throw     *Throw `json:"throw"`
}

// Event is one beat of the show. Keys match the GameEvent union in engine.ts.
type Event map[string]any

func (e Event) kind() string { return e["type"].(string) }

// Rng returns a float in [0, 1).
type Rng func() float64

func (rng Rng) int(n int) int { return min(n-1, int(math.Floor(rng()*float64(n)))) }

func newState() State { return State{Phase: "lobby", Players: []Player{}} }

func (s *State) index(id string) int {
	return slices.IndexFunc(s.Players, func(p Player) bool { return p.ID == id })
}

func (s *State) player(id string) *Player {
	if i := s.index(id); i >= 0 {
		return &s.Players[i]
	}
	return nil
}

func (s *State) alive() []*Player {
	out := []*Player{}
	for i := range s.Players {
		if s.Players[i].Lives > 0 {
			out = append(out, &s.Players[i])
		}
	}
	return out
}

func (s *State) isTurn(id string) bool { return s.Phase == "playing" && s.Turn != nil && *s.Turn == id }

func (s *State) canOwe(id string) bool {
	p := s.player(id)
	return p != nil && s.isTurn(id) && !s.Choosing && s.Total >= oweMin && p.Lives > 1
}

func (s *State) nextAfter(id string) string {
	i := s.index(id)
	for k := 1; k <= len(s.Players); k++ {
		if p := s.Players[(i+k)%len(s.Players)]; p.Lives > 0 && p.ID != id {
			return p.ID
		}
	}
	return id
}

// step applies one action and returns the events it caused. On error the state is unchanged.
func (s *State) step(a Action, rng Rng) ([]Event, error) {
	ev := []Event{}
	pass := func(from any, to, why string) {
		s.Turn, s.Choosing = &to, false
		ev = append(ev, Event{"type": "turn", "id": to, "from": from, "why": why})
	}
	finishIfLast := func() bool {
		left := s.alive()
		if s.Phase != "playing" || len(left) > 1 {
			return false
		}
		s.Phase, s.Turn, s.Choosing, s.Total, s.Winner = "over", nil, false, 0, nil
		if len(left) == 1 {
			id := left[0].ID
			s.Winner = &id
			left[0].Wins++
			ev = append(ev, Event{"type": "over", "winner": id})
		}
		return true
	}
	// The last missing "ready" can also come from a bot sitting down or from the only one not ready leaving.
	startIfReady := func() {
		if s.Phase != "lobby" || len(s.Players) < 2 || slices.ContainsFunc(s.Players, func(p Player) bool { return !p.Ready }) {
			return
		}
		// Bots are always ready. Left alone they wait for a person.
		if a.Type != "ready" && !slices.ContainsFunc(s.Players, func(p Player) bool { return !p.Bot }) {
			return
		}
		s.Phase, s.Total, s.Rolls, s.Winner = "playing", 0, 0, nil
		s.Round++
		for i := range s.Players {
			s.Players[i].Lives = startLives
		}
		first := s.Players[rng.int(len(s.Players))].ID
		ev = append(ev, Event{"type": "started", "first": first, "round": s.Round})
		pass(nil, first, "start")
	}

	p := s.player(a.ID)
	if p == nil && a.Type != "join" && a.Type != "leave" && a.Type != "reset" {
		return nil, errors.New("You are not at this table.")
	}
	if (a.Type == "roll" || a.Type == "owe" || a.Type == "choose") && !s.isTurn(a.ID) {
		return nil, errors.New("Not your turn.")
	}

	switch a.Type {
	case "join":
		if p != nil {
			break
		}
		if s.Phase != "lobby" {
			return nil, errors.New("This round is already running.")
		}
		if len(s.Players) >= maxPlayers {
			return nil, errors.New("This table is full.")
		}
		taken := func(look int) bool {
			return slices.ContainsFunc(s.Players, func(p Player) bool { return p.Look == look })
		}
		look := 0
		if a.Look != nil && *a.Look >= 0 && *a.Look < maxPlayers {
			look = *a.Look
		}
		if taken(look) {
			for look = 0; taken(look); look++ {
			}
		}
		name := []rune(strings.TrimFunc(a.Name, isSpace))
		name = name[:min(16, len(name))]
		if len(name) == 0 {
			name = []rune("Gast")
		}
		s.Players = append(s.Players, Player{ID: a.ID, Name: string(name), Bot: a.Bot, Connected: true, Look: look, Lives: startLives, Ready: a.Bot})
		ev = append(ev, Event{"type": "joined", "id": a.ID})
		startIfReady()
	case "leave":
		if p == nil {
			break
		}
		wasTurn, heir, name := s.isTurn(a.ID), s.nextAfter(a.ID), p.Name
		i := s.index(a.ID)
		s.Players = slices.Delete(slices.Clone(s.Players), i, i+1)
		ev = append(ev, Event{"type": "left", "id": a.ID, "name": name})
		if !finishIfLast() && wasTurn {
			pass(a.ID, heir, "next")
		}
		startIfReady()
	case "connection":
		p.Connected = a.Connected
	case "ready":
		if s.Phase != "lobby" {
			return nil, errors.New("The round is already running.")
		}
		p.Ready = a.Ready
		ev = append(ev, Event{"type": "readied", "id": a.ID, "ready": a.Ready})
		startIfReady()
	case "stake": // the amount is kept in Extras. Whoever changes it asks everybody else again.
		if s.Phase != "lobby" {
			return nil, errors.New("The round is already running.")
		}
		for i := range s.Players {
			if o := &s.Players[i]; o.ID != a.ID && !o.Bot && o.Ready {
				o.Ready = false
				ev = append(ev, Event{"type": "readied", "id": o.ID, "ready": false})
			}
		}
	case "roll":
		die, before := rng.int(6)+1, s.Total
		counted, total := die != 3, before
		if counted { // rule of 3: it is free
			total += die
		}
		bust := total > limit
		s.Rolls++
		s.Total = total
		if bust {
			s.Total = 0
		}
		seed := rng.int(1 << 31)
		var t Throw
		if a.Throw != nil {
			t = Throw{clamp(a.Throw.Angle, -1.2, 1.2), clamp(a.Throw.Power, 0, 1), clamp(a.Throw.Spin, -1, 1)}
		} else {
			t.Angle = (rng() - 0.5) * 0.9
			t.Power = 0.35 + rng()*0.5
			t.Spin = rng()*2 - 1
		}
		ev = append(ev, Event{"type": "rolled", "id": a.ID, "die": die, "before": before, "total": total,
			"counted": counted, "bust": bust, "seed": seed, "throw": t})
		if bust {
			lost := p.Lives
			p.Lives = 0
			ev = append(ev, Event{"type": "died", "id": a.ID, "total": total, "livesLost": lost, "alive": len(s.alive())})
		}
		if !finishIfLast() {
			pass(a.ID, s.nextAfter(a.ID), "next")
		}
	case "owe":
		if !s.canOwe(a.ID) {
			if p.Lives <= 1 {
				return nil, errors.New("Your last life is not for sale.")
			}
			return nil, errors.New("Only from 10 up.")
		}
		from := s.Total
		p.Lives--
		s.Total, s.Choosing = 0, true
		ev = append(ev, Event{"type": "owed", "id": a.ID, "from": from, "lives": p.Lives})
	case "choose":
		t := s.player(a.Target)
		switch {
		case t == nil:
			return nil, errors.New("You are not at this table.")
		case !s.Choosing:
			return nil, errors.New("Turn it down first.")
		case t.Lives <= 0:
			return nil, errors.New("Let the dead rest.")
		case t.ID == a.ID:
			return nil, errors.New("Then just roll.")
		}
		ev = append(ev, Event{"type": "chose", "id": a.ID, "target": t.ID})
		pass(a.ID, t.ID, "chosen")
	case "reset":
		s.Phase, s.Total, s.Turn, s.Choosing, s.Winner = "lobby", 0, nil, false, nil
		for i := range s.Players {
			s.Players[i].Lives = startLives
			s.Players[i].Ready = s.Players[i].Bot
		}
		ev = append(ev, Event{"type": "reset"})
	default:
		return nil, errors.New("Unknown action.")
	}
	return ev, nil
}

// isSpace matches what String.trim removes in JavaScript.
func isSpace(r rune) bool { return r == '\uFEFF' || r != '\u0085' && unicode.IsSpace(r) }

func clamp(v, lo, hi float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		v = 0
	}
	return max(lo, min(hi, v))
}

// botAction plays for bots and for people who went away. Each has a nerve: the count from which
// they would rather burn a life than roll.
func botAction(s *State, id string, rng Rng) Action {
	me := s.player(id)
	if s.Choosing {
		if rng() < 0.55 {
			var victim *Player
			for _, p := range s.alive() {
				if p.ID != id && (victim == nil || p.Lives > victim.Lives) {
					victim = p
				}
			}
			if victim != nil {
				return Action{Type: "choose", ID: id, Target: victim.ID}
			}
		}
		return Action{Type: "roll", ID: id}
	}
	nerve := 11 + me.Look%3
	if me.Lives <= 2 {
		nerve++
	}
	if s.canOwe(id) && s.Total >= nerve {
		return Action{Type: "owe", ID: id}
	}
	return Action{Type: "roll", ID: id}
}
