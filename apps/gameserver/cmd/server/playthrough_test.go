package main

import (
	"context"
	"encoding/json"
	"regexp"
	"testing"
	"time"

	"gameserver/games/dicegame"
	"gameserver/games/owe_drahn"
	owedrahndb "gameserver/games/owe_drahn/database"
	"gameserver/games/tell_it"
	"gameserver/games/tictactoe"
	"gameserver/internal/playtest"
)

// TestPlaythrough plays every game to its end over real websockets. Run it with -v to read along.
func TestPlaythrough(t *testing.T) {
	diceGame := dicegame.NewDiceGame()
	diceGame.BustDelay = 10 * time.Millisecond
	diceGame.AwayTime = 50 * time.Millisecond
	oweDrahn := owe_drahn.NewGame(owedrahndb.NewMemory())
	oweDrahn.AwayTime = 50 * time.Millisecond
	oweDrahn.PlayDelay = 20 * time.Millisecond
	tellIt := tell_it.NewGame(nil)
	tellIt.AwayTime = 50 * time.Millisecond
	srv := startTestServer(t,
		diceGame,
		oweDrahn,
		tellIt,
		tictactoe.NewTicTacToe(),
	)
	const (
		playerWon = `^p\d+ won$`
		symbolWon = `^[XO] won$`
		stories   = `^3 stories: p\d: p\d writes .+ \| p\d: p\d writes .+ \| p\d: p\d writes .+$`
	)
	tests := []struct {
		name    string
		outcome string // regular expression
		playtest.Options
	}{
		{"dicegame", playerWon, playtest.Options{Game: "dicegame"}},
		{"dicegame with a reconnect", playerWon, playtest.Options{Game: "dicegame", ReconnectAfter: 3}},
		{"dicegame with a player who vanishes", "^p2 won$", playtest.Options{Game: "dicegame", VanishAfter: 3}},
		{"dicegame with a player who leaves", "^p2 won$", playtest.Options{Game: "dicegame", LeaveAfter: 3}},
		{"owedrahn", playerWon, playtest.Options{Game: "owedrahn"}},
		{"owedrahn with a full table", playerWon, playtest.Options{Game: "owedrahn", Players: 10}},
		{"owedrahn with a reconnect", playerWon, playtest.Options{Game: "owedrahn", Players: 3, ReconnectAfter: 3}},
		{"owedrahn with a player who vanishes", playerWon, playtest.Options{Game: "owedrahn", Players: 3, VanishAfter: 3}},
		{"owedrahn with a player who leaves", playerWon, playtest.Options{Game: "owedrahn", Players: 3, LeaveAfter: 3}},
		{"tellit", stories, playtest.Options{Game: "tellit", Players: 3}},
		{"tellit with a reconnect", stories, playtest.Options{Game: "tellit", Players: 3, ReconnectAfter: 3}},
		{"tellit with a player who vanishes", stories, playtest.Options{Game: "tellit", Players: 3, VanishAfter: 3}},
		{"tellit with a player who leaves", stories, playtest.Options{Game: "tellit", Players: 3, LeaveAfter: 3}},
		{"tictactoe", symbolWon, playtest.Options{Game: "tictactoe"}},
		{"tictactoe with a reconnect", symbolWon, playtest.Options{Game: "tictactoe", ReconnectAfter: 2}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			ctx, cancel := context.WithTimeout(t.Context(), time.Minute)
			defer cancel()
			tt.URL = srv.url
			result, err := playtest.Play(ctx, tt.Options)
			for _, line := range result.Lines {
				t.Log(line)
			}
			if err != nil {
				t.Fatal(err)
			}
			if !regexp.MustCompile(tt.outcome).MatchString(result.Outcome) {
				t.Errorf("outcome %q does not match %s", result.Outcome, tt.outcome)
			}
			t.Logf("%s after %d moves in %s", result.Outcome, result.Moves, result.Took.Round(time.Millisecond))
		})
	}
}

// TestPlayersGetReadyAgainAfterANewBet seats two automatic players with somebody who changes the main bet,
// like a person in a browser
func TestPlayersGetReadyAgainAfterANewBet(t *testing.T) {
	srv := startOweDrahn(t)
	person, _ := srv.sit(t, "room", false)
	ctx, cancel := context.WithCancel(t.Context())
	played := make(chan playtest.Result, 1)
	go func() {
		result, _ := playtest.Play(ctx, playtest.Options{
			URL: srv.url, Game: "owedrahn", Room: "room", Players: 2, ReactionTime: 100 * time.Millisecond,
		})
		played <- result
	}()
	defer func() {
		cancel()
		for _, line := range (<-played).Lines {
			t.Log(line)
		}
	}()

	waitForReady := func(want int) {
		t.Helper()
		for {
			m, err := person.receive("game_state")
			if err != nil {
				t.Fatalf("%d players should be ready: %v", want, err)
			}
			var state struct{ Players []struct{ Ready bool } }
			if err := json.Unmarshal(m.Data, &state); err != nil {
				t.Fatal(err)
			}
			ready := 0
			for _, p := range state.Players {
				if p.Ready {
					ready++
				}
			}
			if ready == want {
				return
			}
		}
	}
	bet := func(amount int) { person.send("set_main_bet", map[string]any{"amount": amount}) }

	waitForReady(1)
	bet(5) // the first player is ready while the second one still thinks
	waitForReady(0)
	waitForReady(2)
	bet(7) // back to the same bet before anybody reacts
	bet(5)
	waitForReady(0)
	waitForReady(2)
	person.send("ready", true)
	if err := person.waitFor("gameStarted"); err != nil {
		t.Error(err)
	}
}
