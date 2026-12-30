package playtest

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// startTable serves one tictactoe seat that always has the turn. It repeats the state while the player still
// thinks, as the real server does when a browser at the table reloads, and ends the game after the first move.
func startTable(t *testing.T) (url string) {
	const running = `[{"type":"game_state","success":true,"data":{"currentTurn":"me"}}]`
	upgrader := websocket.Upgrader{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			t.Error(err)
			return
		}
		defer conn.Close()
		send := func(message string) { conn.WriteMessage(websocket.TextMessage, []byte(message)) }

		conn.ReadMessage() // join_room
		send(`[{"type":"join_room_result","success":true,"data":{"clientId":"me","roomId":"table"}}]`)
		send(running)
		time.Sleep(50 * time.Millisecond)
		send(running)

		conn.ReadMessage()                 // make_move
		time.Sleep(100 * time.Millisecond) // a second move would be sent now
		send(`[{"type":"game_state","success":true,"data":{"gameOver":true}}]`)
		conn.ReadMessage() // until the player leaves
	}))
	t.Cleanup(srv.Close)
	return "ws" + strings.TrimPrefix(srv.URL, "http")
}

func TestPlayMovesOnceWhenTheStateRepeatsDuringThePause(t *testing.T) {
	result, err := Play(t.Context(), Options{
		URL: startTable(t), Game: "tictactoe", Room: "table", Players: 1, ReactionTime: 200 * time.Millisecond,
	})
	if err != nil {
		t.Fatal(err)
	}
	if result.Moves != 1 {
		t.Errorf("expected 1 move, got %d:\n%s", result.Moves, strings.Join(result.Lines, "\n"))
	}
}

func TestPlayFailsWithoutTheRequestedReconnect(t *testing.T) {
	_, err := Play(t.Context(), Options{
		URL: startTable(t), Game: "tictactoe", Room: "table", Players: 1, ReconnectAfter: 5,
		ReactionTime: 200 * time.Millisecond,
	})
	if err == nil || !strings.Contains(err.Error(), "never reconnected") {
		t.Errorf("expected an error about the reconnect, got %v", err)
	}
}
