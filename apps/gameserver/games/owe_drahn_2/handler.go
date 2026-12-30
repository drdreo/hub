package owe_drahn_2

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand/v2"
	"slices"
	"sync"
	"time"

	"gameserver/internal/client"
	"gameserver/internal/interfaces"
	"gameserver/internal/protocol"

	"github.com/google/uuid"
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

// table is one room. Seats have public ids; the client ids that can reclaim them are never sent out by us.
type table struct {
	mu       sync.Mutex
	state    State
	seats    map[string]string // client id -> seat id
	gone     map[string]time.Time
	turnAt   time.Time // zero = no clock
	resetAt  time.Time
	nextSeat int
}

func (g *Game) InitializeRoom(_ context.Context, room interfaces.Room, _ json.RawMessage) error {
	t := &table{state: newState(), seats: map[string]string{}, gone: map[string]time.Time{}}
	room.SetState(t)
	go func() {
		tick := time.NewTicker(tickEvery)
		defer tick.Stop()
		for now := range tick.C {
			if room.IsClosed() {
				return
			}
			g.tick(room, t, now)
		}
	}()
	return nil
}

func (g *Game) OnClientJoin(c interfaces.Client, room interfaces.Room, o interfaces.CreateRoomOptions) {
	t := room.State().(*table)
	t.mu.Lock()
	defer t.mu.Unlock()
	t.nextSeat++
	seat := fmt.Sprintf("s%d", t.nextSeat)
	you := ""
	if err := g.act(room, t, Action{Type: "join", ID: seat, Name: o.PlayerName, Bot: c.IsBot()}); err == nil {
		t.seats[c.ID()] = seat
		you = seat
	}
	// Whoever cannot sit down watches.
	c.Send(welcome(t, you))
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
		delete(t.seats, c.ID())
		delete(t.gone, seat)
		_ = g.act(room, t, Action{Type: "leave", ID: seat})
	}
}

func (g *Game) OnClientReconnect(c interfaces.Client, room interfaces.Room, oldID string) error {
	t := room.State().(*table)
	t.mu.Lock()
	defer t.mu.Unlock()
	seat := t.seats[oldID]
	if seat == "" {
		// The room already let us in. Undo that, so the client can join fresh on the same socket.
		room.Leave(c)
		c.SetRoom(nil)
		return errors.New("That seat is gone.")
	}
	delete(t.seats, oldID)
	delete(t.gone, seat)
	t.seats[c.ID()] = seat
	_ = g.act(room, t, Action{Type: "connection", ID: seat, Connected: true})
	c.Send(welcome(t, seat))
	return nil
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
		send(room, M{"t": "signal", "from": seat, "kind": m.Kind, "data": m.Data})
		return nil
	}
	return errors.New("unknown message")
}

func (g *Game) dropBot(room interfaces.Room, t *table, seat string) {
	for id, s := range t.seats {
		if s == seat {
			delete(t.seats, id)
			if c := room.Clients()[id]; c != nil {
				room.Leave(c)
				c.Close()
			}
		}
	}
	_ = g.act(room, t, Action{Type: "leave", ID: seat})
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
			_ = g.act(room, t, Action{Type: "connection", ID: seat, Connected: false})
		} else if t.state.Phase == "lobby" && now.Sub(t.gone[seat]) > lobbyGrace {
			// Mid-round the seat stays and plays itself, so a dropped phone never ruins the game.
			delete(t.seats, id)
			delete(t.gone, seat)
			_ = g.act(room, t, Action{Type: "leave", ID: seat})
		}
	}
	if !t.resetAt.IsZero() && now.After(t.resetAt) {
		t.resetAt = time.Time{}
		_ = g.act(room, t, Action{Type: "reset"})
	}
	if !t.turnAt.IsZero() && now.After(t.turnAt) && t.state.Turn != nil {
		_ = g.act(room, t, botAction(&t.state, *t.state.Turn, g.rng))
	}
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
	if slices.ContainsFunc(ev, func(e Event) bool { return e.kind() == "over" }) {
		t.resetAt = now.Add(beat + resetAfter)
	}
	t.turnAt = time.Time{}
	if t.state.Turn != nil {
		wait := turnTime
		if p := t.state.player(*t.state.Turn); p.Bot {
			wait = 700*time.Millisecond + time.Duration(g.rng()*900)*time.Millisecond
		} else if !p.Connected {
			wait = awayTime
		}
		t.turnAt = now.Add(beat + wait)
	}
	send(room, M{"t": "update", "events": ev, "state": t.state, "deadlineIn": t.deadlineIn(now)})
	return nil
}

func (t *table) deadlineIn(now time.Time) any {
	if t.turnAt.IsZero() {
		return nil
	}
	return t.turnAt.Sub(now).Milliseconds()
}

type M = interfaces.M

func welcome(t *table, you string) *protocol.Response {
	return protocol.NewSuccessResponse(msgType, M{"t": "welcome", "you": you, "state": t.state})
}

func send(room interfaces.Room, m M) {
	msg := protocol.NewSuccessResponse(msgType, m)
	for _, c := range room.Clients() {
		if !c.IsBot() {
			c.Send(msg)
		}
	}
}
