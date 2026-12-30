package client

import (
	"gameserver/internal/interfaces"
	"gameserver/internal/protocol"
	"gameserver/internal/safe"
	"gameserver/internal/session"
	"sync"
	"sync/atomic"
	"time"

	"github.com/rs/zerolog/log"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"golang.org/x/time/rate"
)

const (
	// Time allowed to write a message to the peer
	writeWait = 10 * time.Second

	// Time allowed to read the next pong message from the peer
	pongWait = 60 * time.Second

	// Send pings to peer with this period
	pingPeriod = (pongWait * 9) / 10

	// Maximum message size allowed from peer
	maxMessageSize = 2048

	// Messages and bytes that may wait for a client to read them. A client that falls further behind is
	// disconnected and can reconnect.
	maxQueuedMessages = 256
	maxQueuedBytes    = 512 << 10

	// Tells a client that its player continues on another connection, so it must not reconnect by itself
	closeReplaced = 4001

	// Messages a client can send per second, and how many at once. Everything beyond is handled later, not refused.
	messagesPerSecond = 20
	messageBurst      = 100
)

// WebSocketClient implements the Client interface
type WebSocketClient struct {
	id        string
	conn      *websocket.Conn
	send      chan []byte
	queued    atomic.Int64 // bytes in send
	largest   int64        // size of the largest message since send was empty, guarded by mu
	room      interfaces.Room
	manager   *Manager
	mu        sync.Mutex
	closed    bool
	OnMessage func(message []byte)
	// OnDisconnect runs once after the connection ended. The client is out of its room by then.
	OnDisconnect func()
}

// NewWebsocketClient creates a new WebSocketClient
func NewWebsocketClient(conn *websocket.Conn, manager *Manager, gameType string) *WebSocketClient {
	client := &WebSocketClient{
		id:        uuid.New().String(),
		conn:      conn,
		send:      make(chan []byte, maxQueuedMessages),
		closed:    false,
		manager:   manager,
		OnMessage: func(message []byte) {},

		OnDisconnect: func() {},
	}

	manager.RegisterClient(client, gameType)

	return client
}

// ID returns the client's unique ID
func (c *WebSocketClient) ID() string {
	return c.id
}

// Send queues a message to be sent to the client. It ends the connection if the client does not keep up.
func (c *WebSocketClient) Send(response *protocol.Response) error {
	c.mu.Lock()
	defer c.mu.Unlock()

	if c.closed {
		return websocket.ErrCloseSent
	}

	queued := c.queued.Load()
	if queued == 0 {
		c.largest = 0
	}
	// The largest message does not count, so that a single one never ends the connection
	if len(c.send) == cap(c.send) || queued-c.largest >= maxQueuedBytes {
		log.Warn().Str("client", c.ID()).Msg("client does not keep up, closing its connection")
		// The pumps notice and clean up. Calling Close here would leave the room in the middle of its event.
		c.conn.Close()
		return websocket.ErrCloseSent
	}

	message := response.ToBytes()
	c.largest = max(c.largest, int64(len(message)))
	c.queued.Add(int64(len(message)))
	c.send <- message // never blocks, only Send adds messages and it holds the lock
	return nil
}

// IsBot returns false for WebSocketClient as it represents a human player
func (c *WebSocketClient) IsBot() bool {
	return false
}

// Room returns the client's current room
func (c *WebSocketClient) Room() interfaces.Room {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.room
}

// SetRoom updates the client's current room
func (c *WebSocketClient) SetRoom(room interfaces.Room) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.room = room
}

// Close terminates the client connection
func (c *WebSocketClient) Close() {
	c.close(true)
}

// close stores a session for a reconnect with only the client ID, if wanted and if the seat has no token
func (c *WebSocketClient) close(storeSession bool) {
	c.mu.Lock()
	if c.closed {
		c.mu.Unlock()
		return
	}
	c.closed = true
	room := c.room
	close(c.send) // Send checks closed under the same lock, so nobody writes to it anymore
	c.mu.Unlock()

	// The lock is released before calling the room. The room calls back into clients, so holding both can deadlock.

	if room != nil {
		if storeSession && room.Token(c.id) == "" {
			session.GetSessionStore().StoreSession(c.id, session.SessionData{
				ClientID: c.id,
				RoomID:   room.ID(),
				GameType: room.GameType(),
				LeftAt:   time.Now(),
			})
		}
		room.Leave(c)
	}

	c.manager.UnregisterClient(c)

	c.conn.Close()
}

// CloseReplaced ends the connection because its player continues on another one
func (c *WebSocketClient) CloseReplaced() {
	reason := websocket.FormatCloseMessage(closeReplaced, "continued on another connection")
	c.conn.WriteControl(websocket.CloseMessage, reason, time.Now().Add(time.Second))
	c.close(false) // the seat is taken
}

// StartPumps begins reading from and writing to the websocket
func (c *WebSocketClient) StartPumps() {
	go c.writePump()
	go c.readPump()
}

// readPump pumps messages from the websocket to the hub
func (c *WebSocketClient) readPump() {
	defer func() {
		c.Close()
		// A failed write can close the client while it is still joining a room, which would leave it in there
		// forever. Joins only happen in this goroutine, so after the loop nothing can add it again.
		if room := c.Room(); room != nil {
			room.Leave(c)
		}
		c.OnDisconnect()
	}()

	c.conn.SetReadLimit(maxMessageSize)
	c.conn.SetReadDeadline(time.Now().Add(pongWait))
	c.conn.SetPongHandler(func(string) error {
		c.conn.SetReadDeadline(time.Now().Add(pongWait))
		return nil
	})

	log.Debug().Str("id", c.ID()).Msg("client connected")

	limiter := rate.NewLimiter(messagesPerSecond, messageBurst)
	for {
		_, message, err := c.conn.ReadMessage()
		if err != nil {
			if websocket.IsUnexpectedCloseError(err, websocket.CloseGoingAway, websocket.CloseAbnormalClosure) {
				log.Printf("error: %v", err)
			}
			break
		}

		// Many messages are often forwarded to the whole room, so a fast sender has to wait instead of the others
		time.Sleep(limiter.Reserve().Delay())

		// Call the message handler
		safe.Do("client message", func() error {
			c.OnMessage(message)
			return nil
		})
	}

	log.Debug().Str("id", c.ID()).Msg("client disconnected")
}

// writePump pumps messages from the hub to the websocket connection
func (c *WebSocketClient) writePump() {
	ticker := time.NewTicker(pingPeriod)
	defer func() {
		ticker.Stop()
		c.Close()
	}()

	for {
		select {
		case message, ok := <-c.send:
			c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if !ok {
				// The hub closed the channel
				c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}

			w, err := c.conn.NextWriter(websocket.TextMessage)
			if err != nil {
				return
			}
			// Start JSON array
			w.Write([]byte("["))
			w.Write(message)
			c.queued.Add(-int64(len(message)))

			// Add queued messages to the current websocket message with a delimiter
			n := len(c.send)
			for range n {
				message := <-c.send
				w.Write([]byte(","))
				w.Write(message)
				c.queued.Add(-int64(len(message)))
			}
			// Close JSON array
			w.Write([]byte("]"))

			if err := w.Close(); err != nil {
				return
			}
		case <-ticker.C:
			c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}
