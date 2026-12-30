// Package playtest plays complete games over real websockets, the way browsers do.
//
// It only knows the public protocol and never touches server state, so it works against a test server,
// a local server and any game that gets a strategy in strategies.go.
package playtest

import (
	"encoding/json"
	"fmt"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

// Message is one server message
type Message struct {
	Type    string          `json:"type"`
	Success bool            `json:"success"`
	Error   string          `json:"error,omitempty"`
	Data    json.RawMessage `json:"data,omitempty"`
}

// Player is one connected client
type Player struct {
	Name string
	// ID and RoomID are known once the player joined
	ID, RoomID string

	url, game string
	conn      *websocket.Conn
	gone      bool // dropped, only used by Manual
	inbox     chan Message
	latest    map[string]Message // newest message of each type
	received  map[string]int     // number of messages of each type
	sent      map[string]int
	moves     int
	log       *transcript
}

// transcript collects what all players sent and received
type transcript struct {
	mu    sync.Mutex
	start time.Time
	print func(line string)
	lines []string
}

func (t *transcript) add(player, direction, msgType string, data any) {
	raw, _ := json.Marshal(data)
	if raw == nil || string(raw) == "null" {
		raw = nil
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	line := fmt.Sprintf("%6dms %-6s %s %s %s", time.Since(t.start).Milliseconds(), player, direction, msgType, raw)
	t.lines = append(t.lines, line)
	if t.print != nil {
		t.print(line)
	}
}

func (p *Player) connect() error {
	conn, _, err := websocket.DefaultDialer.Dial(p.url+"?game="+p.game, nil)
	if err != nil {
		return fmt.Errorf("connect %s: %w", p.Name, err)
	}
	inbox := make(chan Message, 1024)
	p.conn, p.inbox = conn, inbox
	go func() {
		defer close(inbox)
		for {
			var batch []Message // the server groups queued messages into one array
			if err := conn.ReadJSON(&batch); err != nil {
				return
			}
			for _, m := range batch {
				inbox <- m
			}
		}
	}()
	return nil
}

// Send sends a message to the server. data may be nil.
func (p *Player) Send(msgType string, data any) error {
	p.log.add(p.Name, "->", msgType, data)
	p.sent[msgType]++
	message := map[string]any{"type": msgType}
	if data != nil {
		message["data"] = data
	}
	return p.conn.WriteJSON(message)
}

func newPlayer(name, url, game string, log *transcript) *Player {
	return &Player{
		Name: name, url: url, game: game, log: log,
		latest: map[string]Message{}, received: map[string]int{}, sent: map[string]int{},
	}
}

// closedTimer has always fired
var closedTimer = func() <-chan time.Time {
	c := make(chan time.Time)
	close(c)
	return c
}()

// receive waits up to timeout for the next message. ok is false if none came.
func (p *Player) receive(timeout time.Duration) (m Message, ok bool, err error) {
	timedOut := closedTimer
	if timeout > 0 {
		timedOut = time.After(timeout)
	} else if len(p.inbox) > 0 {
		timedOut = nil // a waiting message goes first
	}
	select {
	case m, open := <-p.inbox:
		if !open {
			return m, false, fmt.Errorf("%s was disconnected", p.Name)
		}
		if m.Success {
			p.log.add(p.Name, "<-", m.Type, m.Data)
		} else {
			p.log.add(p.Name, "<-", m.Type+" FAILED", m.Error)
		}
		p.latest[m.Type] = m
		p.received[m.Type]++
		if m.Success && (m.Type == "join_room_result" || m.Type == "reconnect_result") {
			var ids struct{ ClientID, RoomID string }
			if err := json.Unmarshal(m.Data, &ids); err != nil {
				return m, true, err
			}
			p.ID, p.RoomID = ids.ClientID, ids.RoomID
		}
		return m, true, nil
	case <-timedOut:
		return m, false, nil
	}
}

// waitFor receives messages until one of the given type arrives
func (p *Player) waitFor(msgType string, timeout time.Duration) (Message, error) {
	deadline := time.Now().Add(timeout)
	for {
		m, ok, err := p.receive(time.Until(deadline))
		if err != nil {
			return m, err
		}
		if !ok {
			return m, fmt.Errorf("%s got no %s within %s", p.Name, msgType, timeout)
		}
		if m.Type == msgType {
			return m, nil
		}
	}
}

func (p *Player) join(roomID string) error {
	data := map[string]any{"gameType": p.game, "playerName": p.Name}
	if roomID != "" {
		data["roomId"] = roomID
	}
	if err := p.Send("join_room", data); err != nil {
		return err
	}
	m, err := p.waitFor("join_room_result", 5*time.Second)
	if err == nil && !m.Success {
		err = fmt.Errorf("%s could not join: %s", p.Name, m.Error)
	}
	return err
}

// Reconnect drops the connection without leaving and takes the seat back on a new one
func (p *Player) Reconnect() error {
	oldID, roomID := p.ID, p.RoomID
	p.log.add(p.Name, "--", "connection dropped", nil)
	p.conn.Close()
	if err := p.connect(); err != nil {
		return err
	}
	// The server only offers the seat once it noticed the drop
	deadline := time.Now().Add(5 * time.Second)
	for {
		if err := p.Send("reconnect", map[string]any{"clientId": oldID, "roomId": roomID}); err != nil {
			return err
		}
		m, err := p.waitFor("reconnect_result", 5*time.Second)
		if err != nil {
			return err
		}
		if m.Success {
			return nil
		}
		if time.Now().After(deadline) {
			return fmt.Errorf("%s could not reconnect: %s", p.Name, m.Error)
		}
		time.Sleep(50 * time.Millisecond)
	}
}
