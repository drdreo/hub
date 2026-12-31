package main

import (
	"encoding/json"
	"errors"
	"io"
	"testing"

	"gameserver/games/tell_it"

	"github.com/gorilla/websocket"
)

func TestKickedPlayerIsTold(t *testing.T) {
	srv := startTestServer(t, tell_it.NewGame(nil))
	for range 10 { // the message used to get lost in about every second try
		t.Run("", func(t *testing.T) {
			t.Parallel()
			sit := func() (*testConn, seat) {
				conn := srv.dial(t, "tellit")
				t.Cleanup(func() { conn.Close() })
				conn.send("join_room", map[string]any{"gameType": "tellit", "roomId": t.Name(), "playerName": "p"})
				return conn, conn.seat(t, "join_room_result")
			}
			a, _ := sit()
			b, _ := sit()
			kicked, mine := sit()
			a.send("vote_kick", map[string]any{"kickUserID": mine.ClientID})
			b.send("vote_kick", map[string]any{"kickUserID": mine.ClientID})
			if err := kicked.waitFor("user_kicked"); err != nil {
				t.Fatal(err)
			}
			var closed *websocket.CloseError
			if err := kicked.waitFor("nothing"); !errors.As(err, &closed) && !errors.Is(err, io.EOF) {
				t.Errorf("waited for the end of the connection of the kicked player, got %v", err)
			}
		})
	}
}

func TestRoomListTellsWhereARoundRuns(t *testing.T) {
	srv := startTestServer(t, tell_it.NewGame(nil))
	watcher := srv.dial(t, "tellit")
	t.Cleanup(func() { watcher.Close() })
	players := []*testConn{srv.dial(t, "tellit"), srv.dial(t, "tellit"), srv.dial(t, "tellit")}
	var last seat
	for _, p := range players {
		t.Cleanup(func() { p.Close() })
		p.send("join_room", map[string]any{"gameType": "tellit", "roomId": "room", "playerName": "p", "useToken": true})
		last = p.seat(t, "join_room_result")
	}
	// The list has to arrive by itself
	want := func(when string, playerCount int, started bool) {
		t.Helper()
		for {
			m, err := watcher.receive("room_list_update")
			if err != nil {
				t.Fatalf("%s: %v", when, err)
			}
			var rooms []struct {
				PlayerCount int
				Started     bool
			}
			if err := json.Unmarshal(m.Data, &rooms); err != nil {
				t.Fatal(err)
			}
			if len(rooms) == 1 && rooms[0].PlayerCount == playerCount && rooms[0].Started == started {
				return
			}
		}
	}
	want("before the start", 3, false)
	players[0].send("start", nil)
	want("while the round runs", 3, true)
	players[2].Close()
	want("after a lost connection", 2, true)
	players[2] = srv.dial(t, "tellit")
	t.Cleanup(func() { players[2].Close() })
	players[2].send("reconnect", map[string]any{"clientId": last.ClientID, "roomId": last.RoomID, "token": last.Token})
	players[2].seat(t, "reconnect_result")
	want("after the reconnect", 3, true)
	for _, p := range players[:2] {
		p.send("vote_finish", nil)
	}
	players[2].Close() // the others voted, so this ends the round
	want("after the end", 2, false)
}
