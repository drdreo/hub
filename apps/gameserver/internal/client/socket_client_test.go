package client

import (
	"gameserver/internal/protocol"
	"gameserver/internal/room"
	"gameserver/internal/session"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// connect returns both ends of a websocket, the server side as a running client
func connect(t *testing.T, manager *Manager) (*WebSocketClient, *websocket.Conn) {
	t.Helper()
	clients := make(chan *WebSocketClient, 1)
	upgrader := websocket.Upgrader{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			t.Error(err)
			return
		}
		c := NewWebsocketClient(conn, manager, "testGame")
		c.StartPumps()
		clients <- c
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
		{"many messages", 16 << 10},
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
