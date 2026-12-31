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
	turnTime   = 30 * time.Second
	awayTime   = 6 * time.Second
	asleepTime = 5 * time.Second // to choose, for somebody who slept while their count was turned down
	lobbyGrace = 20 * time.Second
	resetAfter = 9 * time.Second
	answerTime = 8 * time.Second // how long an unanswered bet holds up a table that is ready
	maxSignal  = 512             // bytes
	burst      = 20.0            // signals a seat may send at once
	refill     = 30.0            // signals per second. A shaken die sends about 12.
	keepRound  = 5 * time.Minute // how long a running round waits when everybody is offline
)

// beats is how long every screen needs to play an event before a bot or the turn clock may act. They are measured, see
// apps/owe-drahn-2/src/moments/beats.ts. Any faster and the screens fall behind until they skip something.
var beats = map[string]time.Duration{
	"rolled": 2700 * time.Millisecond, "died": 1500 * time.Millisecond, "owed": 1300 * time.Millisecond,
	"chose": 600 * time.Millisecond, "turn": 500 * time.Millisecond, "started": 1800 * time.Millisecond,
}

const (
	quickRoll = 1300 * time.Millisecond // below the danger zone the throw is short
	bigRoll   = 3200 * time.Millisecond // it kills, or the count stands on the limit
	air       = 100 * time.Millisecond  // once per move, for slow lines and phones
)

// show is how long the screens are busy with the events of one move.
func show(ev []Event) time.Duration {
	var d time.Duration
	for _, e := range ev {
		total, _ := e["total"].(int)
		switch {
		case e.kind() != "rolled":
			d += beats[e.kind()]
		case total < oweMin:
			d += quickRoll
		case total >= limit:
			d += bigRoll
		default:
			d += beats["rolled"]
		}
	}
	if d > 0 {
		d += air
	}
	return d
}

// hurry is how much faster bots think when they are the only ones alive.
const hurry = 4

var botNames = []string{
	"Resi", "Sepp", "Vroni", "Franzl", "Mitzi", "Poldi", "Burgi", "Ferdl", "Traudl", "Schorsch",
	"Leni", "Xaver", "Zenzi", "Wastl", "Gretl", "Hiasl", "Moidl", "Pepi", "Liesl", "Toni",
	"Rosl", "Alois", "Kathi", "Loisl", "Steffi", "Girgl", "Hanni", "Muckl", "Evi", "Korbi",
}

// Game keeps no data and touches no database. Everything lives in the room's table.
type Game struct {
	rng  Rng
	rate float64
}

// NewGame takes its luck from rng. A rate above 1 is fast-forward for robots: it shortens the animations, the bots'
// thinking and the pause between rounds, but not the time people have.
func NewGame(rng Rng, rate float64) *Game {
	if rate <= 0 {
		rate = 1
	}
	return &Game{rng: rng, rate: rate}
}

func RegisterGame(r interfaces.GameRegistry) { r.RegisterGame(NewGame(rand.Float64, 1)) }

func (g *Game) fast(d time.Duration) time.Duration { return time.Duration(float64(d) / g.rate) }

// botTime is how long a bot thinks. Quick while nothing can happen, and nervous as soon as something can.
func (g *Game) botTime(s *State) time.Duration {
	least, most := 300.0, 700.0
	if s.Choosing || s.Total >= oweMin {
		least, most = 1000, 2500
	}
	if s.onlyBots() {
		least, most = least/hurry, most/hurry
	}
	return g.fast(time.Duration(least+g.rng()*(most-least)) * time.Millisecond)
}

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
	turnFrom time.Time     // when the screens are done with the last move and the turn clock starts
	turnAt   time.Time     // zero = no clock
	turnFull time.Duration // what a person who is there gets for this turn
	resetAt  time.Time
	holdAt   time.Time // until when everybody waits for the answer to a bet. Zero = nobody does.
	emptyAt  time.Time // since when nobody is there and all clocks stand still. Zero = somebody is.
	nextSeat int
	waiting  []waiter
	extras   Extras
	ante     []string // seats that put their stake in when the round started
	nextBet  int
	ticking  bool
}

// waiter came while a round was running, or found the table full. They watch, and sit down as soon as they can.
type waiter struct {
	client interfaces.Client
	name   string
	look   *int
}

func newTable() *table {
	return &table{state: newState(), seats: map[string]string{}, keys: map[string]string{},
		gone: map[string]time.Time{}, signals: map[string]*bucket{}, extras: newExtras()}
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
	// The clock starts with the first client: of two rooms made at the same moment the server drops one, unclosed.
	room.SetState(newTable())
	return nil
}

// startClock runs the table until its room is closed. The caller holds t.mu.
func (g *Game) startClock(room interfaces.Room, t *table) {
	if t.ticking {
		return
	}
	t.ticking = true
	go func() {
		tick := time.NewTicker(g.fast(tickEvery))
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
}

func (g *Game) OnClientJoin(c interfaces.Client, room interfaces.Room, o interfaces.CreateRoomOptions) {
	t := room.State().(*table)
	t.mu.Lock()
	defer t.mu.Unlock()
	var had struct {
		Key  string `json:"key"`
		Look *int   `json:"look"`
		Peek bool   `json:"peek"` // who sits here? See peek.
	}
	_ = json.Unmarshal(o.Options, &had) // no or strange options: a new player
	if seat := t.keys[had.Key]; seat != "" && !had.Peek {
		g.startClock(room, t)
		t.standStill(room.Clients(), time.Now())
		maps.DeleteFunc(t.seats, func(_, s string) bool { return s == seat })
		delete(t.gone, seat)
		t.seats[c.ID()] = seat
		g.try(room, t, Action{Type: "connection", ID: seat, Connected: true})
		c.Send(welcome(t, seat, had.Key))
		return
	}
	if had.Peek {
		// Only looking through the window. Nobody at the table notices, and no clock runs because of it.
		c.Send(protocol.NewSuccessResponse(msgType, t.peek()))
		room.Leave(c)
		c.SetRoom(nil)
		return
	}
	g.startClock(room, t)
	t.standStill(room.Clients(), time.Now())
	w := waiter{client: c, name: o.PlayerName, look: had.Look}
	if err := g.sit(room, t, w); err != nil {
		// Whoever cannot sit down watches.
		if !c.IsBot() {
			t.waiting = append(t.waiting, w)
			t.noteWatching()
			defer sendExtras(room, t)
		}
		c.Send(welcome(t, "", ""))
	}
}

// peek is what the table tells somebody who has the link but has not sat down: no keys, no seats, no chips.
func (t *table) peek() M {
	players := []M{}
	for _, p := range t.state.Players {
		players = append(players, M{"name": p.Name, "look": p.Look, "bot": p.Bot, "connected": p.Connected, "alive": p.Lives > 0})
	}
	return M{"t": "peek", "phase": t.state.Phase, "players": players, "watching": slices.Clone(t.extras.Watching)}
}

// noteWatching writes down who has no seat yet, for the screens.
func (t *table) noteWatching() {
	t.extras.Watching = []Watcher{}
	for _, w := range t.waiting {
		look := 0
		if w.look != nil && *w.look >= 0 && *w.look < maxPlayers {
			look = *w.look
		}
		t.extras.Watching = append(t.extras.Watching, Watcher{Name: cleanName(w.name), Look: look})
	}
}

// sit gives somebody a seat of their own and tells them the key to it.
func (g *Game) sit(room interfaces.Room, t *table, w waiter) error {
	t.nextSeat++
	seat := fmt.Sprintf("s%d", t.nextSeat)
	if err := g.act(room, t, Action{Type: "join", ID: seat, Name: w.name, Bot: w.client.IsBot(), Look: w.look}); err != nil {
		return err
	}
	t.seats[w.client.ID()] = seat
	key := ""
	if !w.client.IsBot() {
		key = uuid.NewString()
		t.keys[key] = seat
	}
	w.client.Send(welcome(t, seat, key))
	return nil
}

// anyWaiting forgets the watchers who left, and tells whether there are others.
func (t *table) anyWaiting(room interfaces.Room) bool {
	if len(t.waiting) == 0 {
		return false
	}
	here := room.Clients()
	t.waiting = slices.DeleteFunc(t.waiting, func(w waiter) bool { return here[w.client.ID()] == nil })
	t.noteWatching()
	return len(t.waiting) > 0
}

// seatWaiting lets the watchers sit down, first come first served.
func (g *Game) seatWaiting(room interfaces.Room, t *table) {
	if !t.anyWaiting(room) {
		return
	}
	for len(t.waiting) > 0 && t.state.Phase == "lobby" && len(t.state.Players) < maxPlayers {
		w := t.waiting[0]
		t.waiting = t.waiting[1:]
		t.noteWatching()
		if err := g.sit(room, t, w); err != nil {
			log.Error().Err(err).Str("roomId", room.ID()).Msg("owe drahn 2: could not seat a watcher")
		}
	}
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
	n := len(t.waiting)
	t.waiting = slices.DeleteFunc(t.waiting, func(w waiter) bool { return w.client.ID() == c.ID() })
	if len(t.waiting) < n {
		t.noteWatching()
		sendExtras(room, t)
	}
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
		Amount int             `json:"amount"`
		Bet    string          `json:"bet"`
		Yes    bool            `json:"yes"`
		Place  string          `json:"place"`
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
	// Everything a seat can repeat at will goes out to the whole table. Moves are limited by whose turn it is.
	limited := []string{"ready", "removeBot", "stake", "place", "bet", "answer", "cancel"}
	if slices.Contains(limited, m.T) && !t.allow(seat) {
		return errors.New("Slow down.")
	}
	switch m.T {
	case "ready", "roll", "owe", "choose":
		return g.act(room, t, Action{Type: m.T, ID: seat, Ready: m.Ready, Throw: m.Throw, Target: m.Target})
	case "removeBot":
		if t.state.Phase != "lobby" {
			return errors.New("The round is already running.")
		}
		for _, p := range slices.Backward(t.state.Players) {
			if p.Bot && (m.Target == "" || m.Target == p.ID) {
				g.dropBot(room, t, p.ID)
				break
			}
		}
		return nil
	case "stake", "place", "bet", "answer", "cancel":
		var err error
		switch m.T {
		case "stake":
			before := t.extras.Stake
			if err = t.setStake(m.Amount); err == nil && t.extras.Stake != before {
				// Nobody starts at a stake they did not agree to.
				err = g.act(room, t, Action{Type: "stake", ID: seat})
			}
		case "place":
			err = t.setPlace(m.Place)
		case "bet":
			err = t.propose(seat, m.Target, m.Amount, time.Now(), g.rng)
		case "answer":
			err = t.answer(seat, m.Bet, m.Yes)
		case "cancel":
			err = t.cancel(seat, m.Bet)
		}
		if err == nil {
			sendExtras(room, t)
			g.goOn(room, t, time.Now())
		}
		return err
	case "signal":
		if len(m.Kind) > 24 || len(m.Data) > maxSignal {
			return errors.New("signal too large")
		}
		if !t.allow(seat) {
			return nil // cosmetic, so nobody misses it
		}
		send(room, M{"t": "signal", "from": seat, "kind": m.Kind, "data": m.Data})
		return nil
	}
	return errors.New("unknown message")
}

// allow counts what a seat sends to everybody besides its moves.
func (t *table) allow(seat string) bool {
	b, now := t.signals[seat], time.Now()
	if b == nil {
		b = &bucket{left: burst, at: now}
		t.signals[seat] = b
	}
	return b.take(now)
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
	if t.standStill(here, now) {
		return
	}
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
		for seat := range t.gone {
			t.gone[seat] = now // they keep their seat for as long as anybody who drops in the lobby
		}
		g.try(room, t, Action{Type: "reset"})
	}
	watching := t.extras.Watching
	g.seatWaiting(room, t) // before anybody can start the next round without them
	if t.botsAnswer(now, g.rng) || !slices.Equal(watching, t.extras.Watching) {
		sendExtras(room, t)
	}
	g.goOn(room, t, now)
	if !t.turnAt.IsZero() && now.After(t.turnAt) && t.state.Turn != nil {
		t.turnAt = now.Add(awayTime) // if the move fails or panics, it is not tried again on every tick
		a := botAction(&t.state, *t.state.Turn, g.rng)
		p := t.state.player(a.ID)
		a.slept = !p.Bot && p.Connected
		g.try(room, t, a)
	}
}

// queued tells whether somebody can sit down before the next round.
func (t *table) queued(room interfaces.Room) bool {
	return t.anyWaiting(room) && len(t.state.Players) < maxPlayers
}

// goOn starts a round that everybody is ready for as soon as nothing holds it up any more: the last open bet is
// answered or too late, and whoever waited has a seat.
func (g *Game) goOn(room interfaces.Room, t *table, now time.Time) {
	ready := t.state.Phase == "lobby" && t.state.allIn()
	if !t.holdAt.IsZero() && !now.Before(t.holdAt) {
		t.voidOpen()
	}
	switch hold := ready && t.asking(); {
	case hold == !t.holdAt.IsZero(): // no change
	case hold:
		t.holdAt = now.Add(answerTime)
		t.extras.Wait = &Wait{For: "answer", until: t.holdAt}
		sendExtras(room, t)
	default:
		t.holdAt = time.Time{}
		t.extras.Wait = nil
		if !ready {
			sendExtras(room, t)
		}
	}
	if ready && t.holdAt.IsZero() && !t.queued(room) {
		g.try(room, t, Action{Type: "go"})
	}
}

// standStill stops all clocks while nobody is there, and reports that. They go on where they were as soon as somebody is back.
func (t *table) standStill(here map[string]interfaces.Client, now time.Time) bool {
	empty := true
	for _, c := range here {
		empty = empty && c.IsBot()
	}
	switch {
	case empty && t.emptyAt.IsZero():
		t.emptyAt = now
	case !empty && !t.emptyAt.IsZero():
		away := now.Sub(t.emptyAt)
		t.emptyAt = time.Time{}
		for _, at := range []*time.Time{&t.turnFrom, &t.turnAt, &t.resetAt, &t.holdAt} {
			if !at.IsZero() {
				*at = at.Add(away)
			}
		}
		for seat, at := range t.gone {
			t.gone[seat] = at.Add(away)
		}
		if w := t.extras.Wait; w != nil {
			w.until = w.until.Add(away)
		}
	}
	return empty
}

// keepOpen lets a running round wait longer than other rooms for people who lost the connection.
func keepOpen(room interfaces.Room, s *State) {
	var wait time.Duration // the usual time
	if s.Phase == "playing" && slices.ContainsFunc(s.Players, func(p Player) bool { return !p.Bot }) {
		wait = keepRound
	}
	if r, ok := room.(interface{ KeepWhenEmpty(time.Duration) }); ok {
		r.KeepWhenEmpty(wait)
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
	before := t.state.Phase
	if before != "playing" {
		// Whoever leaves makes room at a full table.
		a.Hold = t.asking() || t.anyWaiting(room) && (len(t.state.Players) < maxPlayers || a.Type == "leave")
	}
	ev, err := t.state.step(a, g.rng)
	if err != nil {
		return err
	}
	if a.slept {
		mark(ev)
	}
	keepOpen(room, &t.state)
	now := time.Now()
	beat := g.fast(show(ev))
	switch {
	case has(ev, "started"):
		t.resetAt = time.Time{}
	case a.Hold && t.state.Phase == "over" && t.state.allIn():
		t.resetAt = now // the next tick clears the table and seats who is waiting
	case has(ev, "over"):
		t.resetAt = now.Add(beat + g.fast(resetAfter))
		log.Info().Str("roomId", room.ID()).Int("round", t.state.Round).Int("rolls", t.state.Rolls).Msg("owe drahn 2: game over")
	}
	g.setClock(t, a, ev, now, beat)
	m := M{"t": "update", "events": ev, "state": t.state, "deadlineIn": t.deadlineIn(now)}
	if paid := t.settle(ev, before); len(paid) > 0 {
		m["extras"] = paid
	}
	send(room, m)
	// Never after "go", which comes from there: if it did not start the round, asking again would never end.
	if a.Type != "go" && (t.state.Phase == "lobby" || !t.holdAt.IsZero()) {
		g.goOn(room, t, now)
	}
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
		t.turnFull = turnTime
		if a.slept && t.state.Choosing {
			t.turnFull = asleepTime
		}
		wait := t.turnFull
		if p.Bot {
			wait = g.botTime(&t.state)
		} else if !p.Connected {
			wait = awayTime
		}
		t.turnFrom = now.Add(beat)
		t.turnAt = t.turnFrom.Add(wait)
	case a.Type != "connection" || a.ID != p.ID:
	case p.Connected:
		// Coming back restores what was left of the turn, never more.
		t.turnAt = t.turnFrom.Add(t.turnFull)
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

// mark tells the screens that somebody slept through their turn.
func mark(ev []Event) {
	for _, e := range ev {
		if slices.Contains([]string{"rolled", "owed", "chose"}, e.kind()) {
			e["slept"] = true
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
	m := M{"t": "welcome", "you": you, "state": t.state, "deadlineIn": t.deadlineIn(time.Now()), "extras": t.extras.clone()}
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

func sendExtras(room interfaces.Room, t *table) {
	send(room, M{"t": "extras", "extras": t.extras.clone()})
}
