package tell_it

import (
	"fmt"
	"strings"
	"testing"
)

func TestSetPlace(t *testing.T) {
	tb := newTable(t, 2)
	for _, place := range []string{"forest", "camp2", strings.Repeat("a", 20), "", "42"} {
		tb.send(1, "set_place", map[string]string{"place": place})
		for player := range tb.ids {
			tb.wantLast(player, "place_update", fmt.Sprintf(`{"place":%q}`, place))
		}
	}
}

func TestSetPlaceIsRefused(t *testing.T) {
	const (
		player  = 0
		watcher = 30
	)
	place := func(name string) any { return map[string]any{"place": name} }
	inLobby := func(*table) {}
	started := func(tb *table) { tb.send(0, "start", nil) }
	ended := func(tb *table) {
		started(tb)
		for player := range maxPlayers {
			tb.vote("vote_finish", player)
		}
		tb.wantStatus(GameStatusEnded)
	}
	for _, tt := range []struct {
		name    string
		prepare func(tb *table)
		sender  int
		data    any
		err     string
	}{
		{"while a game runs", started, player, place("beach"), "the game has already started"},
		{"after the game", ended, player, place("beach"), "the game has already started"},
		{"from somebody who only watches", inLobby, watcher, place("beach"), "user not found"},
		{"with upper case", inLobby, player, place("Beach"), "place is invalid"},
		{"with a space", inLobby, player, place("the beach"), "place is invalid"},
		{"with a line break", inLobby, player, place("beach\n"), "place is invalid"},
		{"with an umlaut", inLobby, player, place("strandhütte"), "place is invalid"},
		{"with a path", inLobby, player, place("../beach"), "place is invalid"},
		{"with 21 characters", inLobby, player, place(strings.Repeat("a", 21)), "place is invalid"},
		{"with a number", inLobby, player, map[string]any{"place": 5}, "place is missing"},
		{"with null", inLobby, player, map[string]any{"place": nil}, "place is missing"},
		{"without a place", inLobby, player, map[string]any{}, "place is missing"},
		{"without data", inLobby, player, nil, "place is missing"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			tb := newTable(t, maxPlayers)
			tb.join()
			tb.send(player, "set_place", place("forest"))
			tt.prepare(tb)
			tb.th.ClearAllMessages()

			tb.send(tt.sender, "set_place", tt.data)
			tb.wantError(tt.sender, "set_place", tt.err)
			for i, id := range tb.ids {
				if tb.th.VerifyMessageReceived(id, "place_update") {
					t.Errorf("player %d got a place_update", i)
				}
			}
			tb.send(player, "request_update", nil)
			tb.wantLast(player, "place_update", `{"place":"forest"}`)
		})
	}
}

func TestPlaceIsShownToWhoeverComes(t *testing.T) {
	const forest = `{"place":"forest"}`
	tb := newTable(t, 1)
	first := tb.join()
	tb.wantLast(first, "place_update", `{"place":""}`)

	tb.send(0, "set_place", map[string]string{"place": "forest"})
	late := tb.join()
	tb.wantLast(late, "place_update", forest)

	// A reconnected player has a new client, so all it got came after the reconnect
	tb.dropConnection(first)
	tb.reconnect(first)
	tb.wantLast(first, "place_update", forest)

	tb.th.ClearAllMessages()
	tb.send(late, "request_update", nil)
	tb.wantLast(late, "place_update", forest)
	if tb.th.VerifyMessageReceived(tb.ids[0], "place_update") {
		t.Error("the update for one client went to somebody else")
	}

	for len(tb.ids) < maxPlayers {
		tb.join()
	}
	watcher := tb.join()
	tb.wantError(watcher, "error", "Game is full")
	tb.wantLast(watcher, "place_update", forest)
	tb.th.ClearAllMessages()
	tb.send(watcher, "request_update", nil)
	tb.wantLast(watcher, "place_update", forest)
	tb.send(0, "set_place", map[string]string{"place": "beach"})
	tb.wantLast(watcher, "place_update", `{"place":"beach"}`)
}

func TestPlaceSurvivesARestart(t *testing.T) {
	tb := newTable(t, 2)
	tb.send(0, "set_place", map[string]string{"place": "forest"})
	tb.send(0, "start", nil)
	tb.vote("vote_finish", 0, 1)
	tb.vote("vote_restart", 0, 1)
	tb.wantStatus(GameStatusWaiting)

	tb.wantLast(tb.join(), "place_update", `{"place":"forest"}`)
	tb.send(1, "set_place", map[string]string{"place": "beach"}) // can be changed again
	tb.wantLast(0, "place_update", `{"place":"beach"}`)
}
