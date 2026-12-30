package client

import (
	"gameserver/internal/protocol"
	"gameserver/internal/room"
	"gameserver/internal/session"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// connect returns both ends of a websocket, the server side as a running client
func connect(t *testing.T, manager *Manager) (*WebSocketClient, *websocket.Conn) {
	t.Helper()
	c, conn := connectIdle(t, manager)
	c.StartPumps()
	return c, conn
}

// connectIdle is connect without running pumps, so that everything sent to the client keeps waiting
func connectIdle(t *testing.T, manager *Manager) (*WebSocketClient, *websocket.Conn) {
	t.Helper()
	clients := make(chan *WebSocketClient, 1)
	upgrader := websocket.Upgrader{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			t.Error(err)
			return
		}
		clients <- NewWebsocketClient(conn, manager, "testGame")
	}))
	t.Cleanup(srv.Close)

	conn, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(srv.URL, "http"), nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { conn.Close() })
	return <-clients, conn
}

func TestClientThatDoesNotReadIsClosed(t *testing.T) {
	session.InitGlobalStore(900)
	tests := []struct {
		name string
		size int
	}{
		{"small messages", 16 << 10},
		{"large messages", 256 << 10},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			manager := NewManager()
			c, _ := connect(t, manager)
			testRoom := room.NewRoom(nil, "testGame", nil)
			if err := testRoom.Join(c); err != nil {
				t.Fatal(err)
			}

			message := protocol.NewSuccessResponse("test", strings.Repeat("x", tt.size))
			var err error
			for i := 0; err == nil; i++ {
				if i > 5000 {
					t.Fatal("the client accepted messages without end")
				}
				err = c.Send(message)
			}
			if queued := len(c.send) * tt.size; queued > maxQueuedBytes+tt.size {
				t.Errorf("expected at most %d queued bytes, got %d", maxQueuedBytes, queued)
			}

			// well below writeWait, which ends the connection only once a write is stuck for that long
			deadline := time.Now().Add(2 * time.Second)
			for len(testRoom.Clients()) > 0 || len(manager.GetClientsByGameType("testGame")) > 0 {
				if time.Now().After(deadline) {
					t.Fatal("expected the client to be closed and out of its room")
				}
				time.Sleep(5 * time.Millisecond)
			}
			if _, exists := session.GetSessionStore().GetSession(c.ID()); !exists {
				t.Error("expected a session, so that the player can reconnect")
			}
		})
	}
}

func TestClientThatReadsGetsEveryMessage(t *testing.T) {
	c, conn := connect(t, NewManager())
	// each one alone is larger than the queue limit
	message := protocol.NewSuccessResponse("test", strings.Repeat("x", 2*maxQueuedBytes))
	for i := range 5 {
		if err := c.Send(message); err != nil {
			t.Fatalf("message %d: %v", i, err)
		}
		conn.SetReadDeadline(time.Now().Add(2 * time.Second))
		if _, _, err := conn.ReadMessage(); err != nil {
			t.Fatalf("message %d: %v", i, err)
		}
	}
}

func TestOnlyTheAllowedNumberOfMessagesWaits(t *testing.T) {
	c, _ := connectIdle(t, NewManager())
	message := protocol.NewSuccessResponse("test", nil)
	for i := range maxQueuedMessages {
		if err := c.Send(message); err != nil {
			t.Fatalf("message %d: %v", i, err)
		}
	}
	refused := make(chan error, 1)
	go func() { refused <- c.Send(message) }()
	select {
	case err := <-refused:
		if err == nil {
			t.Error("expected an error for one message too many")
		}
	case <-time.After(2 * time.Second):
		t.Fatal("Send blocks when the queue is full")
	}
}

// The end of a game can send one large message and small ones around it
func TestLargeMessageDoesNotCrowdOutTheNextOnes(t *testing.T) {
	c, conn := connectIdle(t, NewManager())
	sizes := []int{10, 2 * maxQueuedBytes, 10, 10}
	for i, size := range sizes {
		if err := c.Send(protocol.NewSuccessResponse("test", strings.Repeat("x", size))); err != nil {
			t.Fatalf("message %d: %v", i, err)
		}
	}
	c.StartPumps()

	var batch []protocol.Response // everything that waited arrives at once
	conn.SetReadDeadline(time.Now().Add(2 * time.Second))
	if err := conn.ReadJSON(&batch); err != nil {
		t.Fatal(err)
	}
	if len(batch) != len(sizes) {
		t.Fatalf("expected %d messages, got %d", len(sizes), len(batch))
	}
	if waiting := c.queued.Load(); waiting != 0 {
		t.Errorf("expected no waiting bytes after everything was sent, got %d", waiting)
	}
}

func TestFastSenderIsSlowedDown(t *testing.T) {
	c, conn := connectIdle(t, NewManager())
	const extra = 10
	received := make(chan string, messageBurst+extra)
	c.OnMessage = func(message []byte) { received <- string(message) }
	c.StartPumps()

	start := time.Now()
	for i := range messageBurst + extra {
		if err := conn.WriteMessage(websocket.TextMessage, []byte(strconv.Itoa(i))); err != nil {
			t.Fatal(err)
		}
	}
	for i := range messageBurst + extra {
		select {
		case message := <-received:
			if message != strconv.Itoa(i) {
				t.Fatalf("expected message %d, got %s", i, message)
			}
		case <-time.After(5 * time.Second):
			t.Fatalf("message %d did not arrive", i)
		}
	}
	if took, want := time.Since(start), (extra-1)*time.Second/messagesPerSecond; took < want {
		t.Errorf("handled all messages in %s, expected at least %s", took, want)
	}
}
