package owe_drahn_2

import (
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"
)

const (
	startStake   = 5
	keepBets     = 60  // finished bets beyond this are forgotten
	botSaysYes   = .75 // how often a bot takes a bet
	botThinks    = 900 * time.Millisecond
	botThinksMax = 1200 * time.Millisecond // on top
)

var (
	stakes  = []int{0, 1, 2, 5, 10, 25, 50}
	amounts = []int{1, 5, 10}
)

// Bet is between two players on themselves: whoever survives longer takes the other's chips.
type Bet struct {
	ID       string    `json:"id"`
	From     string    `json:"from"`
	To       string    `json:"to"`
	Amount   int       `json:"amount"`
	Status   string    `json:"status"` // open | on | declined | won | lost | void. Won and lost are From's side.
	answerAt time.Time // when a bot has made up its mind
}

func (b Bet) live() bool           { return b.Status == "open" || b.Status == "on" }
func (b Bet) has(seat string) bool { return b.From == seat || b.To == seat }

// Extras is everything about chips, next to the rules of the game. Mirrors Extras in src/net/extras.ts.
type Extras struct {
	Stake int            `json:"stake"` // chips everyone puts in per round, the last one alive takes the lot
	Chips map[string]int `json:"chips"` // running balance per seat, over all rounds
	Bets  []Bet          `json:"bets"`
	Antes int            `json:"antes"` // how many put their stake in this round. Some may have left since.
	Place string         `json:"place"` // where the screens let this table play, "" = they pick by its name
	// Who came too late for this round or found the table full. They play as soon as there is a seat.
	Watching []Watcher `json:"watching"`
	Wait     *Wait     `json:"wait"` // what the next round waits for, if there is a limit to it
}

// Watcher has no seat yet. The look is the one they want. If it is taken by then, they get another one.
type Watcher struct {
	Name string `json:"name"`
	Look int    `json:"look"`
}

// Wait is either for the answer to a bet, or after a round for everybody to be ready. Then the lobby comes back.
type Wait struct {
	For   string    `json:"for"`  // answer | ready
	Left  int64     `json:"left"` // ms, when this is sent
	until time.Time // no part of the message: the clocks of the screens are different
}

// moment is what the chips look like once the screens have played the event at index At.
type moment struct {
	At     int    `json:"at"`
	Extras Extras `json:"extras"`
}

func newExtras() Extras {
	return Extras{Stake: startStake, Chips: map[string]int{}, Bets: []Bet{}, Watching: []Watcher{}}
}

func (x Extras) clone() Extras {
	x.Chips, x.Bets, x.Watching = maps.Clone(x.Chips), slices.Clone(x.Bets), slices.Clone(x.Watching)
	if x.Wait != nil {
		w := *x.Wait
		w.Left = max(0, time.Until(w.until).Milliseconds())
		x.Wait = &w
	}
	return x
}

// settle pays what the events of one action decided. `before` is the phase the table was in.
func (t *table) settle(ev []Event, before string) []moment {
	var out []moment
	for i, e := range ev {
		id, _ := e["id"].(string)
		switch e.kind() {
		case "started":
			t.ante = nil
			for _, p := range t.state.Players {
				t.ante = append(t.ante, p.ID)
			}
			t.extras.Antes, t.extras.Wait = len(t.ante), nil
			if before == "over" { // straight into the next round, so nothing cleared the old bets
				t.extras.Bets = []Bet{}
			}
			t.voidOpen()
		case "died":
			t.fall(id)
		case "left":
			// Walking out of a round is not a way out of a bet.
			if before == "playing" {
				t.fall(id)
			}
			t.void(func(b Bet) bool { return b.has(id) })
			delete(t.extras.Chips, id)
		case "over":
			winner, _ := e["winner"].(string)
			for _, seat := range t.ante {
				if seat != winner && t.state.player(seat) != nil {
					t.extras.Chips[seat] -= t.extras.Stake
				}
			}
			// Whoever walked out has left their stake on the table.
			t.extras.Chips[winner] += t.extras.Stake * (len(t.ante) - 1)
			t.void(func(Bet) bool { return true })
			t.extras.Wait = &Wait{For: "ready", until: t.resetAt}
		case "reset":
			t.extras.Bets, t.extras.Wait = []Bet{}, nil
		default:
			continue
		}
		out = append(out, moment{At: i, Extras: t.extras.clone()})
	}
	return out
}

// fall settles the bets of somebody who did not survive.
func (t *table) fall(dead string) {
	for i := range t.extras.Bets {
		b := &t.extras.Bets[i]
		if !b.live() || !b.has(dead) {
			continue
		}
		winner := b.From
		switch {
		case b.Status == "open": // nobody had said yes yet
			b.Status = "void"
			continue
		case b.From == dead:
			winner, b.Status = b.To, "lost"
		default:
			b.Status = "won"
		}
		t.extras.Chips[winner] += b.Amount
		t.extras.Chips[dead] -= b.Amount
	}
}

// void calls bets off.
func (t *table) void(which func(Bet) bool) {
	for i := range t.extras.Bets {
		if b := &t.extras.Bets[i]; b.live() && which(*b) {
			b.Status = "void"
		}
	}
}

// voidOpen calls off what nobody answered in time.
func (t *table) voidOpen() { t.void(func(b Bet) bool { return b.Status == "open" }) }

// asking tells whether somebody still has to answer a bet.
func (t *table) asking() bool {
	return slices.ContainsFunc(t.extras.Bets, func(b Bet) bool { return b.Status == "open" })
}

var errBetsClosed = errors.New("Bets are made before the round starts.")

func (t *table) setStake(n int) error {
	switch {
	case t.state.Phase != "lobby":
		return errors.New("The round is already running.")
	case !slices.Contains(stakes, n):
		return errors.New("Not a stake we play for.")
	}
	t.extras.Stake = n
	return nil
}

// setPlace keeps what somebody picked. Which places exist is up to the screens, so a new one needs no new server.
func (t *table) setPlace(id string) error {
	switch {
	case t.state.Phase != "lobby":
		return errors.New("The round is already running.")
	case len(id) > 16 || strings.Trim(id, "abcdefghijklmnopqrstuvwxyz") != "":
		return errors.New("No such place.")
	}
	t.extras.Place = id
	return nil
}

func (t *table) propose(from, to string, amount int, now time.Time, rng Rng) error {
	a, b := t.state.player(from), t.state.player(to)
	switch {
	case a == nil || b == nil || from == to:
		return errors.New("Pick somebody at this table.")
	case t.state.Phase != "lobby":
		return errBetsClosed
	case !slices.Contains(amounts, amount):
		return errors.New("Not an amount we bet.")
	}
	for _, x := range t.extras.Bets {
		if x.Status == "open" && x.From == from {
			return errors.New("One question at a time.")
		}
		if x.live() && x.has(from) && x.has(to) {
			return errors.New("You two already have a bet.")
		}
	}
	t.nextBet++
	bet := Bet{ID: fmt.Sprintf("bet%d", t.nextBet), From: from, To: to, Amount: amount, Status: "open"}
	if b.Bot {
		bet.answerAt = now.Add(botThinks + time.Duration(rng()*float64(botThinksMax)))
	}
	if len(t.extras.Bets) >= keepBets {
		if i := slices.IndexFunc(t.extras.Bets, func(x Bet) bool { return !x.live() }); i >= 0 {
			t.extras.Bets = slices.Delete(t.extras.Bets, i, i+1)
		}
	}
	t.extras.Bets = append(t.extras.Bets, bet)
	return nil
}

// answer takes or declines a bet.
func (t *table) answer(seat, id string, yes bool) error {
	i := slices.IndexFunc(t.extras.Bets, func(b Bet) bool { return b.ID == id && b.To == seat && b.Status == "open" })
	switch {
	case t.state.Phase != "lobby":
		return errBetsClosed
	case i < 0:
		return errors.New("That bet is off.")
	case yes:
		t.extras.Bets[i].Status = "on"
	default:
		t.extras.Bets[i].Status = "declined"
	}
	return nil
}

func (t *table) cancel(seat, id string) error {
	n := len(t.extras.Bets)
	t.extras.Bets = slices.DeleteFunc(t.extras.Bets, func(b Bet) bool {
		return b.ID == id && b.From == seat && b.Status == "open"
	})
	if len(t.extras.Bets) == n {
		return errors.New("Too late, that bet is on.")
	}
	return nil
}

// botsAnswer lets bots reply to the bets they were offered, and reports whether anything changed.
func (t *table) botsAnswer(now time.Time, rng Rng) bool {
	changed := false
	for _, b := range slices.Clone(t.extras.Bets) {
		if b.Status != "open" || b.answerAt.IsZero() || now.Before(b.answerAt) {
			continue
		}
		if t.answer(b.To, b.ID, rng() < botSaysYes) == nil {
			changed = true
		}
	}
	return changed
}
