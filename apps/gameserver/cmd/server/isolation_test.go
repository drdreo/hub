package main

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	testgame "gameserver/games/test"
	"gameserver/games/tictactoe"
	"gameserver/internal/client"
	"gameserver/internal/game"
	"gameserver/internal/interfaces"
	"gameserver/internal/playtest"
	"gameserver/internal/room"
	"gameserver/internal/router"
	"gameserver/internal/session"

	"github.com/gorilla/websocket"
	"github.com/rs/zerolog"
)

// faultyGame panics or hangs on request
type faultyGame struct {
	*testgame.TestGame
	hang chan struct{}
}

func (g *faultyGame) HandleMessage(c interfaces.Client, r interfaces.Room, msgType string, _ []byte) error {
	switch msgType {
	case "panic":
		var players map[string]*int
		*players[c.ID()] = 1
	case "panic_later":
		r.After(time.Millisecond, func() { panic("timer") })
	case "hang":
		<-g.hang
	}
	return nil
}

// connections of earlier tests may still be closing, so the global store is only set once
var initSessions = sync.OnceFunc(func() { session.InitGlobalStore(900) })

type testServer struct {
	router *router.Router
	rooms  *room.RoomManager
	url    string
}

func startTestServer(t *testing.T, games ...interfaces.Game) *testServer {
	t.Helper()
	previous := zerolog.GlobalLevel()
	zerolog.SetGlobalLevel(zerolog.Disabled)
	t.Cleanup(func() { zerolog.SetGlobalLevel(previous) })

	initSessions()
	registry := game.NewRegistry()
	for _, g := range games {
		registry.RegisterGame(g)
	}
	clients := client.NewManager()
	rooms := room.NewRoomManager(registry)
	rt := router.NewRouter(context.Background(), clients, rooms, registry)
	rooms.SetRoomListChangeCallback(rt.BroadcastRoomListChange)

	upgrader := websocket.Upgrader{CheckOrigin: func(*http.Request) bool { return true }}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		c := client.NewWebsocketClient(conn, clients, r.URL.Query().Get("game"))
		c.OnMessage = func(m []byte) { rt.HandleMessage(c, m) }
		c.OnDisconnect = func() { rt.HandleDisconnect(c) }
		c.StartPumps()
	}))
	t.Cleanup(srv.Close)
	return &testServer{router: rt, rooms: rooms, url: "ws" + strings.TrimPrefix(srv.URL, "http")}
}

type testConn struct{ *websocket.Conn }

func (s *testServer) dial(t *testing.T, gameType string) *testConn {
	t.Helper()
	conn, _, err := websocket.DefaultDialer.Dial(s.url+"?game="+gameType, nil)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	return &testConn{conn}
}

func (c *testConn) send(msgType string, data any) {
	c.WriteJSON(map[string]any{"type": msgType, "data": data})
}

func (c *testConn) join(gameType, roomID string) error {
	c.send("join_room", map[string]any{"gameType": gameType, "roomId": roomID, "playerName": "p"})
	return c.waitFor("join_room_result")
}

// waitFor reads messages until one of the given type arrives
func (c *testConn) waitFor(msgType string) error {
	_, err := c.receive(msgType)
	return err
}

// receive is waitFor with the message. The others that arrived together with it are lost.
func (c *testConn) receive(msgType string) (playtest.Message, error) {
	c.SetReadDeadline(time.Now().Add(2 * time.Second))
	for {
		var messages []playtest.Message
		if err := c.ReadJSON(&messages); err != nil {
			return playtest.Message{}, fmt.Errorf("waiting for %s: %w", msgType, err)
		}
		for _, m := range messages {
			if m.Type == msgType {
				return m, nil
			}
		}
	}
}

func TestFaultsStayInTheirRoom(t *testing.T) {
	faulty := &faultyGame{TestGame: testgame.NewTestGame(), hang: make(chan struct{})}
	defer close(faulty.hang)
	srv := startTestServer(t, faulty)

	bad, good := srv.dial(t, "testGame"), srv.dial(t, "testGame")
	defer bad.Close()
	defer good.Close()
	if err := bad.join("testGame", "bad"); err != nil {
		t.Fatal(err)
	}
	if err := good.join("testGame", "good"); err != nil {
		t.Fatal(err)
	}

	t.Run("a panic only drops that event", func(t *testing.T) {
		bad.send("panic", nil)
		if err := bad.waitFor("error"); err != nil {
			t.Fatal(err)
		}
		bad.send("ping", nil)
		if err := bad.waitFor("pong"); err != nil {
			t.Errorf("room did not survive the panic: %v", err)
		}
	})

	t.Run("a panic in a timer is contained", func(t *testing.T) {
		bad.send("panic_later", nil)
		time.Sleep(20 * time.Millisecond)
		good.send("ping", nil)
		if err := good.waitFor("pong"); err != nil {
			t.Error(err)
		}
	})

	t.Run("a stuck game does not hold up other rooms", func(t *testing.T) {
		bad.send("hang", nil)
		time.Sleep(20 * time.Millisecond)

		srv.rooms.Cleanup()
		late := srv.dial(t, "testGame")
		defer late.Close()
		if err := late.join("testGame", "good"); err != nil {
			t.Errorf("could not join a healthy room: %v", err)
		}
		fresh := srv.dial(t, "testGame")
		defer fresh.Close()
		if err := fresh.join("testGame", "fresh"); err != nil {
			t.Errorf("could not create a room: %v", err)
		}
	})
}

// Players joining and dropping at the same time used to deadlock a shared room and to crash the
// process with "concurrent map clone and map write" for separate rooms.
func TestConnectionChurn(t *testing.T) {
	for _, shared := range []bool{true, false} {
		t.Run(fmt.Sprintf("shared room %v", shared), func(t *testing.T) {
			srv := startTestServer(t, tictactoe.NewTicTacToe())
			stop := time.Now().Add(2 * time.Second)
			var joins atomic.Int64
			var wg sync.WaitGroup
			for worker := range 4 {
				wg.Go(func() {
					for i := 0; time.Now().Before(stop); i++ {
						roomID := "shared"
						if !shared {
							roomID = fmt.Sprintf("%d-%d", worker, i)
						}
						conn, _, err := websocket.DefaultDialer.Dial(srv.url+"?game=tictactoe", nil)
						if err != nil {
							t.Errorf("dial: %v", err)
							return
						}
						conn.NetConn().(*net.TCPConn).SetLinger(0) // frees the local port right away
						err = (&testConn{conn}).join("tictactoe", roomID)
						if err == nil && !shared {
							_, err = srv.rooms.GetRoom(roomID)
							srv.rooms.RemoveRoom(roomID) // stays below the room limit
						}
						conn.Close()
						if err != nil {
							t.Errorf("after %d joins: %v", joins.Load(), err)
							return
						}
						joins.Add(1)
					}
				})
			}
			wg.Wait()
			t.Logf("%d joins", joins.Load())
		})
	}
}

func TestSimultaneousJoinsShareOneRoom(t *testing.T) {
	srv := startTestServer(t, testgame.NewTestGame())
	const players = 8
	start := make(chan struct{})
	var wg sync.WaitGroup
	for range players {
		conn := srv.dial(t, "testGame")
		defer conn.Close()
		wg.Go(func() {
			<-start
			if err := conn.join("testGame", "link"); err != nil {
				t.Error(err)
			}
		})
	}
	close(start)
	wg.Wait()

	r, err := srv.rooms.GetRoom("link")
	if err != nil {
		t.Fatal(err)
	}
	if got := len(r.Clients()); got != players {
		t.Errorf("expected all %d players in one room, got %d", players, got)
	}
}
