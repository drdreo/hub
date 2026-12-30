package main

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"gameserver/games/owe_drahn"
	owedrahndb "gameserver/games/owe_drahn/database"
	"gameserver/internal/session"

	"github.com/gorilla/websocket"
)

type seat struct{ ClientID, RoomID, Token string }

// sit joins a room of Owe Drahn with a new connection
func (s *testServer) sit(t *testing.T, roomID string, useToken bool) (*testConn, seat) {
	t.Helper()
	conn := s.dial(t, "owedrahn")
	t.Cleanup(func() { conn.Close() })
	conn.send("join_room", map[string]any{
		"gameType": "owedrahn", "roomId": roomID, "playerName": "p", "useToken": useToken,
	})
	return conn, conn.seat(t, "join_room_result")
}

func (c *testConn) seat(t *testing.T, msgType string) (got seat) {
	t.Helper()
	m, err := c.receive(msgType)
	if err != nil {
		t.Fatal(err)
	}
	if !m.Success {
		t.Fatalf("%s: %s", msgType, m.Error)
	}
	if err := json.Unmarshal(m.Data, &got); err != nil {
		t.Fatal(err)
	}
	return got
}

// reconnect asks for a seat with a new connection and returns the error of the server
func (s *testServer) reconnect(t *testing.T, old seat, takeOver bool) (*testConn, string) {
	t.Helper()
	conn := s.dial(t, "owedrahn")
	t.Cleanup(func() { conn.Close() })
	conn.send("reconnect", map[string]any{
		"clientId": old.ClientID, "roomId": old.RoomID, "token": old.Token, "takeOver": takeOver,
	})
	m, err := conn.receive("reconnect_result")
	if err != nil {
		t.Fatal(err)
	}
	if m.Success {
		var got seat
		if err := json.Unmarshal(m.Data, &got); err != nil {
			t.Fatal(err)
		}
		if got.Token != old.Token || got.RoomID != old.RoomID {
			t.Errorf("the seat changed from %+v to %+v", old, got)
		}
	}
	return conn, m.Error
}

// drop closes the connection and waits until the server noticed
func (s *testServer) drop(t *testing.T, conn *testConn, roomID, clientID string) {
	t.Helper()
	conn.Close()
	r, err := s.rooms.GetRoom(roomID)
	if err != nil {
		t.Fatal(err)
	}
	for deadline := time.Now().Add(2 * time.Second); r.Clients()[clientID] != nil; time.Sleep(time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("the server did not notice the closed connection")
		}
	}
}

func (s *testServer) playerCount(t *testing.T, roomID string) (count int) {
	t.Helper()
	r, err := s.rooms.GetRoom(roomID)
	if err != nil {
		t.Fatal(err)
	}
	r.Run(func() error {
		count = len(r.State().(*owe_drahn.GameState).Players)
		return nil
	})
	return count
}

func startOweDrahn(t *testing.T) *testServer {
	return startTestServer(t, owe_drahn.NewGame(owedrahndb.NewMemory()))
}

func TestTokenTakesOverAConnectionThatLooksAlive(t *testing.T) {
	srv := startOweDrahn(t)
	old, mine := srv.sit(t, "room", true)
	srv.sit(t, "room", false)

	if _, err := srv.reconnect(t, mine, false); err == "" {
		t.Error("took the seat of an open connection without asking for it")
	}
	back, err := srv.reconnect(t, mine, true)
	if err != "" {
		t.Fatal(err)
	}
	back.send("ready", true)
	if err := back.waitFor("game_state"); err != nil {
		t.Error(err)
	}
	if got := srv.playerCount(t, "room"); got != 2 {
		t.Errorf("got %d players, want 2", got)
	}

	var closed *websocket.CloseError
	if err := old.waitFor("nothing"); !errors.As(err, &closed) || closed.Code != 4001 {
		t.Errorf("the old connection ended with %v, want close code 4001", err)
	}
	// The end of the old connection does not affect the new one
	back.send("ping", nil)
	if err := back.waitFor("pong"); err != nil {
		t.Error(err)
	}
}

func TestSeatSurvivesAConnectionLostDuringTheReconnect(t *testing.T) {
	srv := startOweDrahn(t)
	conn, mine := srv.sit(t, "room", true)
	srv.sit(t, "room", false)
	srv.drop(t, conn, "room", mine.ClientID)

	for range 3 { // the browser never learns about its new IDs
		lost, err := srv.reconnect(t, mine, true)
		if err != "" {
			t.Fatal(err)
		}
		lost.Close()
	}
	if _, err := srv.reconnect(t, mine, true); err != "" {
		t.Fatal(err)
	}
	if got := srv.playerCount(t, "room"); got != 2 {
		t.Errorf("got %d players, want 2", got)
	}
}

func TestSeatWithATokenNeedsTheToken(t *testing.T) {
	srv := startOweDrahn(t)
	conn, mine := srv.sit(t, "room", true)
	other, theirs := srv.sit(t, "room", true)
	if mine.Token == "" || theirs.Token == "" || mine.Token == theirs.Token {
		t.Fatalf("expected two different tokens, got %q and %q", mine.Token, theirs.Token)
	}
	srv.drop(t, conn, "room", mine.ClientID)

	for name, claim := range map[string]seat{
		"without a token":          {ClientID: mine.ClientID, RoomID: "room"},
		"with an unknown token":    {ClientID: mine.ClientID, RoomID: "room", Token: "unknown"},
		"with a token and no room": {ClientID: mine.ClientID, Token: mine.Token},
	} {
		if _, err := srv.reconnect(t, claim, true); err == "" {
			t.Errorf("got the seat %s", name)
		}
	}
	if _, err := srv.reconnect(t, mine, false); err != "" {
		t.Errorf("the owner did not get the seat back: %s", err)
	}

	other.send("leave_room", nil)
	if err := other.waitFor("leave_room_result"); err != nil {
		t.Fatal(err)
	}
	if _, err := srv.reconnect(t, theirs, true); err == "" {
		t.Error("the token is still valid after leaving")
	}
}

func TestOnlyTheOwnerGetsTheToken(t *testing.T) {
	srv := startOweDrahn(t)
	witness, legacy := srv.sit(t, "room", false)
	if legacy.Token != "" {
		t.Error("got a token without asking for one")
	}
	conn, mine := srv.sit(t, "room", true)
	conn.send("join_room", map[string]any{}) // answers with the current seat
	if got := conn.seat(t, "reconnect_result"); got != mine {
		t.Errorf("joining again returned %+v, want %+v", got, mine)
	}
	srv.drop(t, conn, "room", mine.ClientID)
	back, err := srv.reconnect(t, mine, true)
	if err != "" {
		t.Fatal(err)
	}
	back.send("handshake", map[string]any{})
	witness.send("ping", nil)

	witness.SetReadDeadline(time.Now().Add(2 * time.Second))
	for {
		_, raw, err := witness.ReadMessage()
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(string(raw), mine.Token) {
			t.Fatalf("another player got the token: %s", raw)
		}
		if strings.Contains(string(raw), `"pong"`) {
			return
		}
	}
}

func TestReconnectWithTheClientIDOnly(t *testing.T) {
	srv := startOweDrahn(t)
	conn, mine := srv.sit(t, "room", false)
	srv.sit(t, "room", true)
	srv.drop(t, conn, "room", mine.ClientID)
	if _, err := srv.reconnect(t, mine, false); err != "" {
		t.Error(err)
	}
}

func TestReconnectWithATokenKeepsOtherSessions(t *testing.T) {
	srv := startOweDrahn(t)
	conn, other := srv.sit(t, "room", false)
	_, mine := srv.sit(t, "room", true)
	srv.drop(t, conn, "room", other.ClientID)

	if _, err := srv.reconnect(t, seat{ClientID: other.ClientID, RoomID: "room", Token: mine.Token}, true); err != "" {
		t.Fatal(err)
	}
	if _, err := srv.reconnect(t, other, false); err != "" {
		t.Errorf("the other player can not come back: %s", err)
	}
}

func TestOnlySeatsWithoutATokenLeaveASession(t *testing.T) {
	srv := startOweDrahn(t)
	legacyConn, legacy := srv.sit(t, "room", false)
	droppedConn, dropped := srv.sit(t, "room", true)
	replacedConn, replaced := srv.sit(t, "room", true)

	srv.drop(t, legacyConn, "room", legacy.ClientID)
	srv.drop(t, droppedConn, "room", dropped.ClientID)
	if _, err := srv.reconnect(t, replaced, true); err != "" {
		t.Fatal(err)
	}
	if err := replacedConn.waitFor("nothing"); err == nil {
		t.Fatal("the old connection is still open")
	}

	time.Sleep(50 * time.Millisecond) // the server stores sessions right before or after the connection ends
	for name, tt := range map[string]struct {
		seat seat
		want bool
	}{"legacy": {legacy, true}, "dropped": {dropped, false}, "replaced": {replaced, false}} {
		if _, got := session.GetSessionStore().GetSession(tt.seat.ClientID); got != tt.want {
			t.Errorf("%s: session exists %t, want %t", name, got, tt.want)
		}
	}
}
