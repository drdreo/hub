package playtest

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
)

// Options describes one game to play
type Options struct {
	URL     string // websocket address, for example ws://localhost:6969/ws
	Game    string // game type, see Games
	Players int    // 0 uses the smallest number the game allows
	Room    string // empty lets the server choose
	// ReconnectAfter drops the connection of the first player after that many of its moves. 0 never does.
	ReconnectAfter int
	// VanishAfter and LeaveAfter take the first player out of the game after that many of its moves, by a lost
	// connection or on purpose. The others play on to the end.
	VanishAfter, LeaveAfter int
	ReactionTime            time.Duration     // pause before each move, so that a browser at the table can show its animations
	Print                   func(line string) // called for each message, may be nil
}

// Result describes a finished game
type Result struct {
	Outcome string
	Moves   int
	Took    time.Duration
	Lines   []string // everything the players sent and received
}

// Games lists the game types that Play knows
func Games() []string {
	names := make([]string, 0, len(strategies))
	for name := range strategies {
		names = append(names, name)
	}
	slices.Sort(names)
	return names
}

// Table is a room with connected players
type Table struct {
	Players []*Player
	log     *transcript
}

// Sit connects the players and joins them into one room
func Sit(o Options) (*Table, error) {
	game, ok := strategies[o.Game]
	if !ok {
		return nil, fmt.Errorf("no strategy for game %q, known are %s", o.Game, strings.Join(Games(), ", "))
	}
	if o.Players == 0 {
		o.Players = game.minPlayers
	}
	// A given room can already have players, for example a browser
	if o.Players < game.minPlayers && o.Room == "" || game.maxPlayers > 0 && o.Players > game.maxPlayers {
		return nil, fmt.Errorf("%s can not be played with %d players", o.Game, o.Players)
	}

	t := &Table{log: &transcript{start: time.Now(), print: o.Print}}
	for i := range o.Players {
		p := newPlayer(fmt.Sprintf("p%d", i+1), o.URL, o.Game, t.log)
		if err := p.connect(); err != nil {
			t.Leave()
			return nil, err
		}
		t.Players = append(t.Players, p)
		if err := p.join(o.Room); err != nil {
			t.Leave()
			return nil, err
		}
		o.Room = p.RoomID
	}
	return t, nil
}

// Leave closes all connections
func (t *Table) Leave() {
	for _, p := range t.Players {
		p.conn.Close()
	}
}

// Play plays one game to its end. It fails if the server rejects a move, drops a player or stops answering.
func Play(ctx context.Context, o Options) (result Result, err error) {
	started := time.Now()
	t, err := Sit(o)
	if err != nil {
		return result, err
	}
	defer t.Leave()
	defer func() {
		result.Took = time.Since(started)
		result.Lines = t.log.lines
	}()

	strategy := strategies[o.Game]
	answered := make(map[*Player]string) // the situation each player reacted to last
	// next returns the move that p owes to what it received so far, or sets the outcome
	next := func(p *Player) Move {
		if result.Outcome = strategy.outcome(p); result.Outcome != "" {
			return Move{}
		}
		move := strategy.next(p, t)
		if move.on == answered[p] {
			return Move{}
		}
		return move
	}
	// readAll looks at every message, because the newest one does not tell what happened in between
	readAll := func(p *Player) (news bool, err error) {
		return p.readAll(func() {
			if move := strategy.next(p, t); move.Type == "" && move.on != "" {
				answered[p] = move.on
			}
		})
	}
	for first := true; ; first = false {
		if ctx.Err() != nil {
			return result, fmt.Errorf("no winner after %d moves: %w", result.Moves, ctx.Err())
		}
		idle := true
		for i, p := range t.Players {
			if p.gone {
				continue
			}
			news, err := readAll(p)
			if err != nil {
				return result, err
			}
			if !news && !first { // what they received while joining is news too
				continue
			}
			idle = false
			move := next(p)
			if move.Type != "" {
				time.Sleep(o.ReactionTime)
				// Right before a move, because then nobody else acts on the update that a reconnect causes
				if o.ReconnectAfter > 0 && i == 0 && p.moves == o.ReconnectAfter {
					o.ReconnectAfter = 0
					if err := p.Reconnect(); err != nil {
						return result, err
					}
				}
				if i == 0 && (o.VanishAfter > 0 && p.moves == o.VanishAfter || o.LeaveAfter > 0 && p.moves == o.LeaveAfter) {
					if o.LeaveAfter == p.moves {
						if err := p.leave(); err != nil {
							return result, err
						}
					}
					p.drop()
					continue
				}
				// The table may have changed during the pause, for example because a browser reloaded
				if _, err := readAll(p); err != nil {
					return result, err
				}
				move = next(p)
			}
			if result.Outcome != "" {
				if o.ReconnectAfter > 0 {
					return result, fmt.Errorf("%s before %s made %d moves, so it never reconnected",
						result.Outcome, t.Players[0].Name, o.ReconnectAfter)
				}
				if o.VanishAfter+o.LeaveAfter > 0 && !t.Players[0].gone {
					return result, fmt.Errorf("%s before %s was gone", result.Outcome, t.Players[0].Name)
				}
				return result, nil
			}
			if move.Type == "" {
				continue
			}
			answered[p] = move.on
			if err := p.Send(move.Type, move.Data); err != nil {
				return result, errors.Join(fmt.Errorf("%s could not send %s", p.Name, move.Type), err)
			}
			p.moves++
			result.Moves++
		}
		if idle {
			time.Sleep(time.Millisecond)
		}
	}
}

// readAll receives everything that already arrived, calls seen after each message and reports if there was anything.
// An error from the server fails, because the strategies only make allowed moves.
func (p *Player) readAll(seen func()) (news bool, err error) {
	for {
		m, ok, err := p.receive(0)
		if err != nil || !ok {
			return news, err
		}
		if !m.Success {
			return true, fmt.Errorf("%s got %s: %s", p.Name, m.Type, m.Error)
		}
		news = true
		seen()
	}
}
