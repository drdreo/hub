package playtest

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"strings"
	"time"
)

// settle is how long the table must be quiet before the next command runs
const settle = 100 * time.Millisecond

// Manual sits the players at a table and runs one command per line of input:
//
//	p1 ready true                                 p1 sends "ready" with the JSON data true
//	turn roll                                     whoever has the turn sends "roll"
//	turn chooseNextPlayer {"nextPlayerId":"$p2"}  $p2 is replaced by the ID of p2
//	p1 drop                                       drops the connection of p1
//	p1 reconnect                                  takes the seat back, drops the connection first if p1 still has one
//	p1 leave_room                                 leaves on purpose
//	wait 5s                                       waits, for example for an animation or a timer
//
// Errors from the server are printed and do not stop it, so that forbidden moves can be tried as well.
func Manual(o Options, input io.Reader) error {
	t, err := Sit(o)
	if err != nil {
		return err
	}
	defer t.Leave()
	t.drain(settle)

	lines := bufio.NewScanner(input)
	for lines.Scan() {
		line := strings.TrimSpace(lines.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if err := t.command(line); err != nil {
			return fmt.Errorf("%q: %w", line, err)
		}
	}
	return lines.Err()
}

func (t *Table) command(line string) error {
	who, rest, _ := strings.Cut(line, " ")
	action, data, _ := strings.Cut(strings.TrimSpace(rest), " ")
	if who == "wait" {
		pause, err := time.ParseDuration(action)
		if err != nil {
			return err
		}
		end := time.Now().Add(pause)
		for time.Now().Before(end) {
			t.drain(min(settle, time.Until(end)))
		}
		return nil
	}

	p := t.find(who, action == "reconnect")
	if p == nil {
		return fmt.Errorf("no such player, or nobody has the turn")
	}
	switch action {
	case "":
		return fmt.Errorf("expected <player> <message type> [JSON data]")
	case "drop":
		p.drop()
	case "reconnect":
		if err := p.Reconnect(); err != nil {
			return err
		}
	default:
		for _, other := range t.Players {
			data = strings.ReplaceAll(data, "$"+other.Name+`"`, other.ID+`"`)
		}
		var payload any
		if data != "" {
			if err := json.Unmarshal([]byte(data), &payload); err != nil {
				return fmt.Errorf("data is not JSON: %w", err)
			}
		}
		if err := p.Send(action, payload); err != nil {
			return err
		}
	}
	t.drain(settle)
	return nil
}

// find returns the player with that name, or the one whose turn it is for "turn"
func (t *Table) find(name string, alsoGone bool) *Player {
	for _, p := range t.Players {
		var state struct{ CurrentTurn string }
		if (!p.gone || alsoGone) && (p.Name == name || name == "turn" && read(p, "game_state", &state) && state.CurrentTurn == p.ID) {
			return p
		}
	}
	return nil
}

// drain receives messages until nobody got one for the given time
func (t *Table) drain(quiet time.Duration) {
	last := time.Now()
	for time.Since(last) < quiet {
		for _, p := range t.Players {
			if p.gone {
				continue
			}
			_, ok, err := p.receive(0)
			if err != nil {
				p.log.add(p.Name, "--", "connection closed by the server", nil)
				p.gone = true
			}
			if ok {
				last = time.Now()
			}
		}
		time.Sleep(time.Millisecond)
	}
}
