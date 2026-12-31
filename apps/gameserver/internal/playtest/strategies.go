package playtest

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

// Move is the next message of a player. An empty Type means wait.
type Move struct {
	Type string
	Data any
	// on identifies the situation the move answers, so that a repeated update is not answered twice.
	// Without a Type it says that the situation is over, and the next one like it is answered again.
	on string
}

type strategy struct {
	minPlayers, maxPlayers int  // maxPlayers 0 is no limit
	useToken               bool // reconnects with a token, like the client of the game
	joinOptions            any  // sent by everybody who joins, may be nil
	next                   func(p *Player, t *Table) Move
	outcome                func(p *Player) string // empty while the game runs
}

// strategies has one entry per game. Add new games here, and to TestPlaythrough.
var strategies = map[string]strategy{
	"owedrahn":  {minPlayers: 2, useToken: true, next: oweDrahnMove, outcome: oweDrahnOutcome},
	"dicegame":  {minPlayers: 2, maxPlayers: 2, next: diceGameMove, outcome: diceGameOutcome},
	"tictactoe": {minPlayers: 2, maxPlayers: 2, next: ticTacToeMove, outcome: ticTacToeOutcome},
	"tellit":    {minPlayers: 2, joinOptions: map[string]any{"look": 3}, next: tellItMove, outcome: tellItOutcome},
}

// read decodes the newest message of a type and reports if there was one
func read(p *Player, msgType string, into any) bool {
	m, ok := p.latest[msgType]
	return ok && json.Unmarshal(m.Data, into) == nil
}

// update identifies the newest game state. The games send exactly one after each move.
func update(p *Player) string {
	return fmt.Sprint(p.received["game_state"])
}

type oweDrahnState struct {
	Players []struct {
		ID       string
		Life     int
		Ready    bool
		Choosing bool
	}
	Started      bool
	Over         bool
	CurrentTurn  string
	CurrentValue int
}

func oweDrahnMove(p *Player, t *Table) Move {
	var s oweDrahnState
	if !read(p, "game_state", &s) || s.Over {
		return Move{}
	}
	if !s.Started {
		if len(s.Players) < len(t.Players) {
			return Move{}
		}
		if p.sent["handshake"] == 0 {
			return Move{Type: "handshake", Data: map[string]any{"uid": ""}, on: "handshake"} // shows the player as connected
		}
		for _, me := range s.Players {
			if me.ID == p.ID && me.Ready {
				return Move{on: "is ready"} // until somebody changes the bet
			}
		}
		return Move{Type: "ready", Data: true, on: "ready"}
	}
	if s.CurrentTurn != p.ID {
		return Move{}
	}

	move := Move{Type: "roll", on: update(p)}
	for _, me := range s.Players {
		if me.ID != p.ID {
			continue
		}
		if me.Choosing {
			for _, other := range s.Players {
				if other.ID != p.ID && other.Life > 0 {
					move.Type, move.Data = "chooseNextPlayer", map[string]any{"nextPlayerId": other.ID}
					return move
				}
			}
		}
		if s.CurrentValue >= 10 && me.Life > 1 {
			move.Type = "loseLife"
		}
	}
	return move
}

func oweDrahnOutcome(p *Player) string {
	var over struct{ Winner string }
	if !read(p, "gameOver", &over) {
		return ""
	}
	return over.Winner + " won"
}

type diceGameState struct {
	Players      map[string]struct{ RoundScore int }
	Started      bool
	CurrentTurn  string
	Winner       string
	Dice         []int
	SelectedDice []int
}

func diceGameMove(p *Player, _ *Table) Move {
	var s diceGameState
	if !read(p, "game_state", &s) || !s.Started || s.CurrentTurn != p.ID {
		return Move{}
	}
	on := update(p)
	if !slices.ContainsFunc(s.Dice, func(die int) bool { return die != 0 }) {
		return Move{Type: "roll", on: on}
	}

	keep := scoringDice(s.Dice)
	for _, index := range keep {
		if !slices.Contains(s.SelectedDice, index) {
			return Move{Type: "select", Data: map[string]any{"diceIndex": index}, on: on}
		}
	}
	if len(keep) == 0 {
		return Move{} // busted, the server ends the turn after a few seconds
	}
	// Few dice left are likely to bust
	bank := s.Players[p.ID].RoundScore >= 300 || len(s.Dice)-len(keep) < 3
	return Move{Type: "set_aside", Data: map[string]any{"endTurn": bank}, on: on}
}

// scoringDice returns the indexes of all ones, fives and values that appear at least three times
func scoringDice(dice []int) []int {
	var indexes []int
	for i, die := range dice {
		count := 0
		for _, other := range dice {
			if other == die {
				count++
			}
		}
		if die == 1 || die == 5 || count >= 3 {
			indexes = append(indexes, i)
		}
	}
	return indexes
}

func diceGameOutcome(p *Player) string {
	var s diceGameState
	if !read(p, "game_state", &s) || s.Winner == "" {
		return ""
	}
	return s.Winner + " won"
}

type ticTacToeState struct {
	Board       [3][3]string
	Players     map[string]struct{ Symbol string }
	CurrentTurn string
	Winner      string
	GameOver    bool
}

func ticTacToeMove(p *Player, _ *Table) Move {
	var s ticTacToeState
	if !read(p, "game_state", &s) || s.GameOver || s.CurrentTurn != p.ID {
		return Move{}
	}
	for row := range s.Board {
		for col, symbol := range s.Board[row] {
			if symbol == "" {
				return Move{Type: "make_move", Data: map[string]any{"row": row, "col": col}, on: update(p)}
			}
		}
	}
	return Move{}
}

func ticTacToeOutcome(p *Player) string {
	var s ticTacToeState
	if !read(p, "game_state", &s) || !s.GameOver {
		return ""
	}
	if s.Winner == "" {
		return "draw"
	}
	return s.Players[s.Winner].Symbol + " won"
}

const (
	tellItTurns = 3 // how many texts each user writes before voting to finish
	tellItPlace = "forest"
)

func tellItMove(p *Player, t *Table) Move {
	var game struct{ Status string }
	if !read(p, "game_status", &game) || game.Status != "started" {
		return tellItLobbyMove(p, t)
	}
	if p.sent["submit_text"] >= tellItTurns {
		return Move{Type: "vote_finish", on: "vote"}
	}

	var story *struct{ Text string }
	if p.sent["submit_text"] > 0 && (!read(p, "story_update", &story) || story == nil) {
		return Move{}
	}
	on := "first"
	if story != nil {
		on = story.Text // each text below is unique, so the last one identifies the story
	}
	text := fmt.Sprintf("%s writes part %d", p.Name, p.sent["submit_text"]+1)
	return Move{Type: "submit_text", Data: map[string]any{"text": text}, on: on}
}

// tellItLobbyMove lets the first player choose the place and start once everybody is there
func tellItLobbyMove(p *Player, t *Table) Move {
	var list struct{ Users []struct{ ID string } }
	if p != t.Players[0] || !read(p, "users_update", &list) || len(list.Users) != len(t.Players) {
		return Move{}
	}
	if p.sent["set_place"] == 0 {
		return Move{Type: "set_place", Data: map[string]any{"place": tellItPlace}, on: "place"}
	}
	var chosen struct{ Place string }
	if !read(p, "place_update", &chosen) || chosen.Place != tellItPlace {
		return Move{}
	}
	return Move{Type: "start", on: "start"}
}

func tellItOutcome(p *Player) string {
	var final struct {
		Stories []struct{ Text, Author string }
	}
	if !read(p, "final_stories", &final) {
		return ""
	}
	texts := make([]string, 0, len(final.Stories))
	for _, story := range final.Stories {
		texts = append(texts, story.Author+": "+story.Text)
	}
	return fmt.Sprintf("%d stories: %s", len(final.Stories), strings.Join(texts, " | "))
}
