package tictactoe

import (
	"fmt"
	"maps"
	"slices"
	"testing"

	"gameserver/internal/client"
	"gameserver/internal/game"
	"gameserver/internal/interfaces"
	"gameserver/internal/room"
)

// table is a room whose clients are named p1, p2 and so on in the order they joined
type table struct {
	t        *testing.T
	registry *game.Registry
	room     *room.GameRoom
	clients  map[string]*client.ClientMock
}

func newTable(t *testing.T, clients int) *table {
	t.Helper()
	tb := &table{t: t, registry: game.NewRegistry(), clients: map[string]*client.ClientMock{}}
	RegisterTicTacToeGame(tb.registry)
	tb.room = room.NewRoom(nil, "tictactoe", nil)
	if err := tb.registry.InitializeRoom(t.Context(), tb.room, nil); err != nil {
		t.Fatal(err)
	}
	for i := range clients {
		tb.join(fmt.Sprintf("p%d", i+1))
	}
	return tb
}

// startedBy returns a table of two where the given player has the first turn
func startedBy(t *testing.T, starter string) *table {
	t.Helper()
	tb := newTable(t, 2)
	tb.giveTurn(starter)
	return tb
}

func (tb *table) state() GameState { return tb.room.State().(GameState) }

func (tb *table) giveTurn(id string) {
	state := tb.state()
	state.CurrentTurn = id
	tb.room.SetState(state)
}

func (tb *table) join(id string) {
	tb.t.Helper()
	c := client.NewClientMock(id)
	tb.clients[id] = c
	if err := tb.registry.HandleClientJoin(c, tb.room, interfaces.CreateRoomOptions{}); err != nil {
		tb.t.Fatal(err)
	}
}

func (tb *table) leave(id string) {
	tb.t.Helper()
	c := tb.clients[id]
	if err := tb.registry.HandleClientLeave(c, tb.room); err != nil {
		tb.t.Fatal(err)
	}
	tb.room.Leave(c)
}

func (tb *table) reconnect(oldID, newID string) error {
	c := client.NewClientMock(newID)
	tb.clients[newID] = c
	return tb.registry.HandleClientReconnect(c, tb.room, interfaces.SeatClaim{ClientID: oldID})
}

// send returns the error that the client gets as the answer, or an empty string
func (tb *table) send(id, msgType, data string) string {
	tb.t.Helper()
	c := tb.clients[id]
	c.ClearMessages()
	if err := tb.registry.HandleMessage(c, msgType, []byte(data)); err != nil {
		tb.t.Fatal(err)
	}
	messages := c.GetSentMessages()
	if len(messages) != 1 {
		tb.t.Fatalf("%s got %d answers to %s, want 1", id, len(messages), msgType)
	}
	return messages[0].Error
}

// move marks a cell, counted from 0 at the top left to 8 at the bottom right
func (tb *table) move(id string, cell int) string {
	tb.t.Helper()
	return tb.send(id, "make_move", fmt.Sprintf(`{"row":%d,"col":%d}`, cell/3, cell%3))
}

// play lets both players mark the cells in turn, beginning with the current player
func (tb *table) play(cells ...int) {
	tb.t.Helper()
	for _, cell := range cells {
		if tb.state().GameOver {
			tb.t.Fatalf("game ended before cell %d", cell)
		}
		player := tb.state().CurrentTurn
		if err := tb.move(player, cell); err != "" {
			tb.t.Fatalf("%s on cell %d: %s", player, cell, err)
		}
	}
}

func (tb *table) symbols() map[string]string {
	symbols := map[string]string{}
	for id, player := range tb.state().Players {
		symbols[id] = player.Symbol
	}
	return symbols
}

func (tb *table) expectSymbols(want map[string]string) {
	tb.t.Helper()
	if got := tb.symbols(); !maps.Equal(got, want) {
		tb.t.Errorf("symbols are %v, want %v", got, want)
	}
}

func (tb *table) expectError(got, want string) {
	tb.t.Helper()
	if got != want {
		tb.t.Errorf("got error %q, want %q", got, want)
	}
}

func (tb *table) expectResult(winner string, draw bool) {
	tb.t.Helper()
	s := tb.state()
	if !s.GameOver || s.Winner != winner || s.DrawGame != draw {
		tb.t.Errorf("got over %v, winner %q, draw %v, want over, winner %q, draw %v",
			s.GameOver, s.Winner, s.DrawGame, winner, draw)
	}
}

func (tb *table) expectFreshGame() {
	tb.t.Helper()
	s := tb.state()
	if s.Board != [3][3]string{} || s.GameOver || s.Winner != "" || s.DrawGame {
		tb.t.Errorf("not a fresh game: %+v", s)
	}
	if _, seated := s.Players[s.CurrentTurn]; !seated {
		tb.t.Errorf("turn belongs to %q, who has no seat", s.CurrentTurn)
	}
}

func TestEveryLineWins(t *testing.T) {
	lines := map[string][3]int{
		"top row": {0, 1, 2}, "middle row": {3, 4, 5}, "bottom row": {6, 7, 8},
		"left column": {0, 3, 6}, "middle column": {1, 4, 7}, "right column": {2, 5, 8},
		"falling diagonal": {0, 4, 8}, "rising diagonal": {2, 4, 6},
	}
	for name, line := range lines {
		var others []int
		for cell := range 9 {
			if !slices.Contains(line[:], cell) {
				others = append(others, cell)
			}
		}
		for _, winner := range []string{"p1", "p2"} {
			t.Run(name+" for "+winner, func(t *testing.T) {
				tb := startedBy(t, winner)
				tb.play(line[0], others[0], line[1], others[1], line[2])
				tb.expectResult(winner, false)
			})
		}
	}
}

func TestFullBoard(t *testing.T) {
	tests := []struct {
		name   string
		cells  []int
		winner string
		draw   bool
	}{
		{"without a line is a draw", []int{0, 1, 2, 4, 3, 5, 7, 6, 8}, "", true},
		{"with a line on the last cell is a win", []int{0, 1, 2, 3, 5, 4, 7, 6, 8}, "p1", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tb := startedBy(t, "p1")
			tb.play(tt.cells...)
			tb.expectResult(tt.winner, tt.draw)
		})
	}
}

func TestRefusedMoves(t *testing.T) {
	tests := []struct {
		name      string
		before    []int
		player    string
		move      string
		wantError string
	}{
		{"out of turn", nil, "p2", `{"row":0,"col":0}`, "Not your turn"},
		{"second move in a row", []int{4}, "p1", `{"row":0,"col":0}`, "Not your turn"},
		{"taken cell", []int{4}, "p2", `{"row":1,"col":1}`, "Cell already occupied"},
		{"above the board", nil, "p1", `{"row":-1,"col":0}`, "Invalid move coordinates"},
		{"below the board", nil, "p1", `{"row":3,"col":0}`, "Invalid move coordinates"},
		{"left of the board", nil, "p1", `{"row":0,"col":-1}`, "Invalid move coordinates"},
		{"right of the board", nil, "p1", `{"row":0,"col":3}`, "Invalid move coordinates"},
		{"not a move", nil, "p1", `"center"`, "Invalid move format"},
		{"after the end", []int{0, 3, 1, 4, 2}, "p2", `{"row":2,"col":2}`, "Game is over"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tb := startedBy(t, "p1")
			tb.play(tt.before...)
			board, turn := tb.state().Board, tb.state().CurrentTurn

			tb.expectError(tb.send(tt.player, "make_move", tt.move), tt.wantError)
			if s := tb.state(); s.Board != board || s.CurrentTurn != turn {
				t.Errorf("refused move changed the game to %+v", s)
			}
		})
	}
}

func TestRestartAfterTheEnd(t *testing.T) {
	tests := []struct {
		name  string
		cells []int
	}{
		{"win", []int{0, 3, 1, 4, 2}},
		{"draw", []int{0, 1, 2, 4, 3, 5, 7, 6, 8}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tb := startedBy(t, "p1")
			tb.play(tt.cells...)
			tb.expectError(tb.send("p2", "restart_game", "null"), "")
			tb.expectFreshGame()
			tb.expectSymbols(map[string]string{"p1": "X", "p2": "O"})
		})
	}
}

func TestRefusedRestart(t *testing.T) {
	finished := []int{0, 3, 1, 4, 2}
	tests := []struct {
		name      string
		clients   int
		cells     []int
		leavers   []string
		sender    string
		wantError string
	}{
		{"during a game", 2, []int{0, 3}, nil, "p1", "Cannot restart a game in progress"},
		{"by a third client", 3, finished, nil, "p3", "Only players can restart the game"},
		{"by a third client after both players left", 3, finished, []string{"p1", "p2"}, "p3", "Only players can restart the game"},
		{"without an opponent", 2, []int{0, 3}, []string{"p2"}, "p1", "Waiting for another player"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tb := newTable(t, tt.clients)
			tb.giveTurn("p1")
			tb.play(tt.cells...)
			for _, id := range tt.leavers {
				tb.leave(id)
			}
			before := tb.state()

			tb.expectError(tb.send(tt.sender, "restart_game", "null"), tt.wantError)
			if s := tb.state(); s.Board != before.Board || s.GameOver != before.GameOver || s.Winner != before.Winner {
				t.Errorf("refused restart changed the game to %+v", s)
			}
		})
	}
}

func TestBothPlayersCanStart(t *testing.T) {
	tests := []struct {
		name  string
		start func(t *testing.T) *table
	}{
		{"first game", func(t *testing.T) *table { return newTable(t, 2) }},
		{"restart", func(t *testing.T) *table {
			tb := startedBy(t, "p1")
			tb.play(0, 3, 1, 4, 2)
			tb.send("p1", "restart_game", "null")
			return tb
		}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			starters := map[string]bool{}
			for range 100 {
				starters[tt.start(t).state().CurrentTurn] = true
			}
			if !starters["p1"] || !starters["p2"] {
				t.Errorf("only %v started in 100 games", starters)
			}
		})
	}
}

func TestSeats(t *testing.T) {
	t.Run("one player waits for the second", func(t *testing.T) {
		tb := newTable(t, 1)
		tb.expectError(tb.move("p1", 0), "Not your turn")
	})

	t.Run("two players start with X and O", func(t *testing.T) {
		tb := newTable(t, 2)
		tb.expectSymbols(map[string]string{"p1": "X", "p2": "O"})
		tb.expectFreshGame()
	})

	t.Run("third client gets no seat", func(t *testing.T) {
		tb := newTable(t, 3)
		messages := tb.clients["p3"].GetSentMessages()
		if len(messages) != 1 || messages[0].Error != "Game is full" {
			t.Errorf("third client got %v, want the error \"Game is full\"", messages)
		}
		tb.expectSymbols(map[string]string{"p1": "X", "p2": "O"})
	})
}

func TestLeavingEndsTheGame(t *testing.T) {
	tb := startedBy(t, "p1")
	tb.play(0)
	tb.clients["p2"].ClearMessages()
	if err := tb.registry.HandleClientLeave(tb.clients["p1"], tb.room); err != nil {
		t.Fatal(err)
	}

	tb.expectResult("", false)
	tb.expectSymbols(map[string]string{"p2": "O"})
	if messages := tb.clients["p2"].GetSentMessages(); len(messages) != 1 || messages[0].Type != "game_state" {
		t.Errorf("opponent got %v, want one game_state", messages)
	}
}

func TestNewPlayersGetAFreshGame(t *testing.T) {
	tests := []struct {
		name    string
		clients int
		cells   []int
		leavers []string
		joiners []string
		symbols map[string]string
	}{
		{"after O left during a game", 2, []int{0, 3}, []string{"p2"}, []string{"p3"}, map[string]string{"p1": "X", "p3": "O"}},
		{"after X left during a game", 2, []int{0, 3}, []string{"p1"}, []string{"p3"}, map[string]string{"p2": "O", "p3": "X"}},
		{"after the loser left", 2, []int{0, 3, 1, 4, 2}, []string{"p2"}, []string{"p3"}, map[string]string{"p1": "X", "p3": "O"}},
		{"after both left", 2, []int{0, 3}, []string{"p1", "p2"}, []string{"p3", "p4"}, map[string]string{"p3": "X", "p4": "O"}},
		{"after the first player left alone", 1, nil, []string{"p1"}, []string{"p2", "p3"}, map[string]string{"p2": "X", "p3": "O"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tb := newTable(t, tt.clients)
			if len(tt.cells) > 0 {
				tb.giveTurn("p1")
				tb.play(tt.cells...)
			}
			for _, id := range tt.leavers {
				tb.leave(id)
			}
			for _, id := range tt.joiners {
				tb.join(id)
			}
			tb.expectFreshGame()
			tb.expectSymbols(tt.symbols)
		})
	}
}

func TestReconnect(t *testing.T) {
	tests := []struct {
		name       string
		starter    string
		cells      []int
		wantTurn   string
		wantWinner string
	}{
		{"on the own turn", "p1", nil, "back", ""},
		{"on the opponent's turn", "p2", nil, "p2", ""},
		{"after winning", "p1", []int{0, 3, 1, 4, 2}, "back", "back"},
		{"after losing", "p2", []int{0, 3, 1, 4, 2}, "p2", "p2"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tb := startedBy(t, tt.starter)
			tb.play(tt.cells...)
			if err := tb.reconnect("p1", "back"); err != nil {
				t.Fatal(err)
			}
			if s := tb.state(); s.CurrentTurn != tt.wantTurn || s.Winner != tt.wantWinner {
				t.Errorf("got turn %q and winner %q, want %q and %q", s.CurrentTurn, s.Winner, tt.wantTurn, tt.wantWinner)
			}
			tb.expectSymbols(map[string]string{"back": "X", "p2": "O"})
		})
	}

	t.Run("without a seat is refused", func(t *testing.T) {
		tb := newTable(t, 3)
		if err := tb.reconnect("p3", "back"); err == nil {
			t.Error("a client without a seat reconnected")
		}
		tb.expectSymbols(map[string]string{"p1": "X", "p2": "O"})
	})
}
