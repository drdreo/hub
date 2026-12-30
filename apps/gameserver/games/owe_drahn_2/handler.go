package owe_drahn_2

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"math/rand/v2"
	"slices"
	"sync"
	"time"

	"gameserver/internal/client"
	"gameserver/internal/interfaces"
	"gameserver/internal/protocol"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"
)

// msgType wraps all of our traffic, both ways. See apps/owe-drahn-2/src/net/protocol.ts.
const msgType = "od2"

const (
	tickEvery  = 200 * time.Millisecond
	turnTime   = 45 * time.Second
	awayTime   = 6 * time.Second
	lobbyGrace = 20 * time.Second
	resetAfter = 9 * time.Second
	maxSignal  = 512                     // bytes
	burst      = 20.0                    // signals a seat may send at once
	refill     = 30.0                    // signals per second. A shaken die sends about 12.
	quickRoll  = 2200 * time.Millisecond // below the danger zone the throw is short
)

// beats is how long every screen needs to play an event before a bot or the turn clock may act.
var beats = map[string]time.Duration{
	"rolled": 3400 * time.Millisecond, "died": 2600 * time.Millisecond, "owed": 2400 * time.Millisecond,
	"chose": 900 * time.Millisecond, "turn": 700 * time.Millisecond, "started": 1800 * time.Millisecond,
}

var botNames = []string{
	"Resi", "Sepp", "Vroni", "Franzl", "Mitzi", "Poldi", "Burgi", "Hias",
	"Kreszenz", "Alois", "Stasi", "Xaver", "Rosl", "Schorsch", "Leni", "Ignaz",
	"Walli", "Kaspar", "Nannerl", "Vinzenz", "Fanny", "Korbinian", "Gretl", "Lois",
	"Zita", "Wendelin", "Hanni", "Quirin", "Moidl",
}

// Game keeps no data and touches no database. Everything lives in the room's table.
type Game struct{ rng Rng }

func RegisterGame(r interfaces.GameRegistry) { r.RegisterGame(&Game{rng: rand.Float64}) }

func (g *Game) Type() string { return "owedrahn2" }

// table is one room. Seat ids are public, and the server tells the whole room every client id. Only the key,
// which nobody but its owner gets to see, gives a seat back after a lost connection.
type table struct {
	mu       sync.Mutex
	state    State
	seats    map[string]string // client id -> seat id
	keys     map[string]string // key -> seat id
	gone     map[string]time.Time
	signals  map[string]*bucket
	turnFrom time.Time // when the screens are done with the last move and the turn clock starts
	turnAt   time.Time // zero = no clock
	resetAt  time.Time
	nextSeat int
}

func newTable() *table {
	return &table{state: newState(), seats: map[string]string{}, keys: map[string]string{},
		gone: map[string]time.Time{}, signals: map[string]*bucket{}}
}

// forget drops everything about a seat except its place in the rules.
func (t *table) forget(seat string) {
	is := func(_, s string) bool { return s == seat }
	maps.DeleteFunc(t.seats, is)
	maps.DeleteFunc(t.keys, is)
	delete(t.gone, seat)
	delete(t.signals, seat)
}

// bucket limits how fast one seat can send signals, which go out to everybody.
type bucket struct {
	left float64
	at   time.Time
}

func (b *bucket) take(now time.Time) bool {
	b.left = min(burst, b.left+now.Sub(b.at).Seconds()*refill)
	b.at = now
	if b.left < 1 {
		return false
	}
	b.left--
	return true
}

func (g *Game) InitializeRoom(_ context.Context, room interfaces.Room, _ json.RawMessage) error {
	t := newTable()
	room.SetState(t)
	go func() {
		tick := time.NewTicker(tickEvery)
		defer tick.Stop()
		for now := range tick.C {
			if room.IsClosed() {
				return
			}
			// As an event of the room, so a panic in here costs one tick and not the whole server.
			_ = room.Run(func() error {
				g.tick(room, t, now)
				return nil
			})
		}
	}()
	return nil
}

func (g *Game) OnClientJoin(c interfaces.Client, room interfaces.Room, o interfaces.CreateRoomOptions) {
	t := room.State().(*table)
	t.mu.Lock()
	defer t.mu.Unlock()
	var had struct {
		Key string `json:"key"`
	}
	_ = json.Unmarshal(o.Options, &had) // no or strange options: a new player
	if seat := t.keys[had.Key]; seat != "" {
		maps.DeleteFunc(t.seats, func(_, s string) bool { return s == seat })
		delete(t.gone, seat)
		t.seats[c.ID()] = seat
		g.try(room, t, Action{Type: "connection", ID: seat, Connected: true})
		c.Send(welcome(t, seat, had.Key))
		return
	}
	t.nextSeat++
	seat := fmt.Sprintf("s%d", t.nextSeat)
	if err := g.act(room, t, Action{Type: "join", ID: seat, Name: o.PlayerName, Bot: c.IsBot()}); err != nil {
		// Whoever cannot sit down watches.
		c.Send(welcome(t, "", ""))
		return
	}
	t.seats[c.ID()] = seat
	key := ""
	if !c.IsBot() {
		key = uuid.NewString()
		t.keys[key] = seat
	}
	c.Send(welcome(t, seat, key))
}

func (g *Game) OnBotAdd(c interfaces.Client, room interfaces.Room, reg interfaces.GameRegistry) (interfaces.Client, string, error) {
	t := room.State().(*table)
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.seats[c.ID()] == "" {
		return nil, "", errors.New("Only players can add bots.")
	}
	if t.state.Phase != "lobby" || len(t.state.Players) >= maxPlayers {
		return nil, "", errors.New("No free seat right now.")
	}
	name := "Bot"
	for _, n := range botNames {
		if !slices.ContainsFunc(t.state.Players, func(p Player) bool { return p.Name == n }) {
			name = n
			break
		}
	}
	return client.NewBotClient(uuid.NewString(), reg), name, nil
}

// OnClientLeave is a deliberate exit. A dropped connection never gets here: see tick.
func (g *Game) OnClientLeave(c interfaces.Client, room interfaces.Room) {
	t := room.State().(*table)
	t.mu.Lock()
	defer t.mu.Unlock()
	if seat := t.seats[c.ID()]; seat != "" {
		t.forget(seat)
		g.try(room, t, Action{Type: "leave", ID: seat})
	}
}

// OnClientReconnect always refuses: it only knows the old client id, and everybody in the room has seen that.
// Our clients come back by joining with their key instead.
func (g *Game) OnClientReconnect(c interfaces.Client, room interfaces.Room, _ string) error {
	// The room already let us in. Undo that, so the client can join on the same socket.
	room.Leave(c)
	c.SetRoom(nil)
	return errors.New("Join with your key to get your seat back.")
}

func (g *Game) HandleMessage(c interfaces.Client, room interfaces.Room, kind string, data []byte) error {
	if kind != msgType {
		return errors.New("unknown message type: " + kind)
	}
	var m struct {
		T      string          `json:"t"`
		Ready  bool            `json:"ready"`
		Throw  *Throw          `json:"throw"`
		Target string          `json:"target"`
		Kind   string          `json:"kind"`
		Data   json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(data, &m); err != nil {
		return errors.New("invalid message")
	}
	t := room.State().(*table)
	t.mu.Lock()
	defer t.mu.Unlock()
	seat := t.seats[c.ID()]
	if seat == "" {
		return errors.New("You are only watching.")
	}
	switch m.T {
	case "ready", "roll", "owe", "choose":
		return g.act(room, t, Action{Type: m.T, ID: seat, Ready: m.Ready, Throw: m.Throw, Target: m.Target})
	case "removeBot":
		if t.state.Phase != "lobby" {
			return errors.New("The round is already running.")
		}
		for _, p := range slices.Backward(t.state.Players) {
			if p.Bot {
				g.dropBot(room, t, p.ID)
				break
			}
		}
		return nil
	case "signal":
		if len(m.Kind) > 24 || len(m.Data) > maxSignal {
			return errors.New("signal too large")
		}
		b, now := t.signals[seat], time.Now()
		if b == nil {
			b = &bucket{left: burst, at: now}
			t.signals[seat] = b
		}
		if !b.take(now) {
			return nil // cosmetic, so nobody misses it
		}
		send(room, M{"t": "signal", "from": seat, "kind": m.Kind, "data": m.Data})
		return nil
	}
	return errors.New("unknown message")
}

func (g *Game) dropBot(room interfaces.Room, t *table, seat string) {
	for id, s := range t.seats {
		if s == seat {
			if c := room.Clients()[id]; c != nil {
				room.Leave(c)
				c.Close()
			}
		}
	}
	t.forget(seat)
	g.try(room, t, Action{Type: "leave", ID: seat})
}

// tick runs the clocks. It also notices dropped connections, which the server does not report to games.
func (g *Game) tick(room interfaces.Room, t *table, now time.Time) {
	t.mu.Lock()
	defer t.mu.Unlock()
	here := room.Clients()
	for id, seat := range t.seats {
		p := t.state.player(seat)
		if _, ok := here[id]; ok || p == nil || p.Bot {
			continue
		}
		if p.Connected {
			t.gone[seat] = now
			g.try(room, t, Action{Type: "connection", ID: seat, Connected: false})
		} else if t.state.Phase == "lobby" && now.Sub(t.gone[seat]) > lobbyGrace {
			// Mid-round the seat stays and plays itself, so a dropped phone never ruins the game.
			t.forget(seat)
			g.try(room, t, Action{Type: "leave", ID: seat})
		}
	}
	if !t.resetAt.IsZero() && now.After(t.resetAt) {
		t.resetAt = time.Time{}
		g.try(room, t, Action{Type: "reset"})
	}
	if !t.turnAt.IsZero() && now.After(t.turnAt) && t.state.Turn != nil {
		t.turnAt = now.Add(awayTime) // if the move fails or panics, it is not tried again on every tick
		g.try(room, t, botAction(&t.state, *t.state.Turn, g.rng))
	}
}

// try applies an action that nobody is waiting for, so the log is the only place where a failure shows.
func (g *Game) try(room interfaces.Room, t *table, a Action) bool {
	err := g.act(room, t, a)
	if err != nil {
		log.Error().Err(err).Str("roomId", room.ID()).Str("seat", a.ID).Str("action", a.Type).Msg("owe drahn 2: action failed")
	}
	return err == nil
}

// act applies an action, sets the clocks and tells everyone. The caller holds t.mu.
func (g *Game) act(room interfaces.Room, t *table, a Action) error {
	ev, err := t.state.step(a, g.rng)
	if err != nil {
		return err
	}
	now := time.Now()
	var beat time.Duration
	for _, e := range ev {
		if total, ok := e["total"].(int); ok && e.kind() == "rolled" && total < oweMin {
			beat += quickRoll
		} else {
			beat += beats[e.kind()]
		}
	}
	if has(ev, "over") {
		t.resetAt = now.Add(beat + resetAfter)
		log.Info().Str("roomId", room.ID()).Int("round", t.state.Round).Int("rolls", t.state.Rolls).Msg("owe drahn 2: game over")
	}
	g.setClock(t, a, ev, now, beat)
	send(room, M{"t": "update", "events": ev, "state": t.state, "deadlineIn": t.deadlineIn(now)})
	return nil
}

// setClock keeps the turn clock. It belongs to the turn: someone else joining, leaving or dropping does not restart it.
func (g *Game) setClock(t *table, a Action, ev []Event, now time.Time, beat time.Duration) {
	if t.state.Turn == nil {
		t.turnAt = time.Time{}
		return
	}
	p := t.state.player(*t.state.Turn)
	move := !slices.Contains([]string{"join", "leave", "ready", "connection"}, a.Type)
	switch {
	case move || has(ev, "turn"):
		wait := turnTime
		if p.Bot {
			wait = 700*time.Millisecond + time.Duration(g.rng()*900)*time.Millisecond
		} else if !p.Connected {
			wait = awayTime
		}
		t.turnFrom = now.Add(beat)
		t.turnAt = t.turnFrom.Add(wait)
	case a.Type != "connection" || a.ID != p.ID:
	case p.Connected:
		// Coming back restores what was left of the turn, never more.
		t.turnAt = t.turnFrom.Add(turnTime)
	default:
		from := t.turnFrom
		if now.After(from) {
			from = now
		}
		if away := from.Add(awayTime); away.Before(t.turnAt) {
			t.turnAt = away
		}
	}
}

func has(ev []Event, kind string) bool {
	return slices.ContainsFunc(ev, func(e Event) bool { return e.kind() == kind })
}

func (t *table) deadlineIn(now time.Time) any {
	if t.turnAt.IsZero() {
		return nil
	}
	return t.turnAt.Sub(now).Milliseconds()
}

type M = interfaces.M

func welcome(t *table, you, key string) *protocol.Response {
	m := M{"t": "welcome", "you": you, "state": t.state}
	if key != "" {
		m["key"] = key
	}
	return protocol.NewSuccessResponse(msgType, m)
}

func send(room interfaces.Room, m M) {
	msg := protocol.NewSuccessResponse(msgType, m)
	for _, c := range room.Clients() {
		if !c.IsBot() {
			c.Send(msg)
		}
	}
}
