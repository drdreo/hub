package dicegame

import (
	"gameserver/internal/client"
	"gameserver/internal/dice"
	"gameserver/internal/game"
	"gameserver/internal/interfaces"
	"gameserver/internal/room"
	"slices"
	"testing"
	"testing/synctest"
	"time"
)

func TestBotDecisions(t *testing.T) {
	tests := []struct {
		name     string
		dice     []int
		setAside []int
		score    int // banked before this turn
		round    int // set aside in this turn
		points   int // of the dice the bot selects
		banks    bool
	}{
		{name: "goes on after one die", dice: []int{1, 2, 2, 3, 4, 6}, points: 100},
		{name: "goes on after two dice", dice: []int{1, 2, 2, 3, 5, 6}, points: 150},
		{name: "banks three dice", dice: []int{1, 1, 2, 3, 3, 5}, points: 250, banks: true},
		{name: "counts the dice set aside before", dice: []int{2, 2, 3, 5}, setAside: []int{1, 1}, round: 200, points: 50, banks: true},
		{name: "goes on with four dice left", dice: []int{2, 2, 3, 4, 5}, setAside: []int{1}, round: 100, points: 50},

		{name: "three of a kind", dice: []int{2, 2, 2, 3, 4, 6}, points: 200, banks: true},
		{name: "four of a kind", dice: []int{2, 3, 3, 3, 3, 4}, points: 600, banks: true},
		{name: "a set and single dice", dice: []int{1, 4, 4, 4, 5, 6}, points: 550, banks: true},
		{name: "two sets with ones", dice: []int{1, 1, 1, 2, 2, 2}, points: 1200, banks: true},
		{name: "two sets with fives", dice: []int{2, 2, 2, 5, 5, 5}, points: 700, banks: true},
		{name: "two other sets", dice: []int{3, 3, 3, 6, 6, 6}, points: 900, banks: true},

		{name: "run 1-6", dice: []int{1, 2, 3, 4, 5, 6}, points: 1500, banks: true},
		{name: "run 1-5", dice: []int{1, 2, 3, 4, 5}, setAside: []int{1}, round: 100, points: 500, banks: true},
		{name: "run 1-5 without a worthless die", dice: []int{1, 2, 3, 3, 4, 5}, points: 500, banks: true},
		{name: "run 1-5 and a five", dice: []int{1, 2, 3, 4, 5, 5}, points: 550, banks: true},
		{name: "run 2-6 without a worthless die", dice: []int{2, 3, 4, 5, 6, 6}, points: 750, banks: true},
		{name: "run 2-6 and a five", dice: []int{2, 3, 4, 5, 5, 6}, points: 800, banks: true},

		{name: "banks to win", dice: []int{1, 2, 2, 3, 4, 6}, score: 2900, points: 100, banks: true},
		{name: "banks to win with the points of this turn", dice: []int{2, 2, 3, 4, 5}, setAside: []int{1}, score: 2850, round: 100, points: 50, banks: true},
		{name: "goes on just before winning", dice: []int{2, 2, 3, 4, 5}, setAside: []int{1}, score: 2800, round: 100, points: 50},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			for range 20 { // the decision must not depend on chance
				diceGame := NewDiceGame()
				bot := NewDiceGameBot(diceGame, nil)
				r := room.NewRoom(nil, "dicegame", nil)
				diceGame.InitializeRoom(t.Context(), r, nil)
				state := r.State().(*GameState)
				diceGame.AddPlayer(bot.ID(), "bot", state)
				state.Started = true
				state.CurrentTurn = bot.ID()
				state.Dice = slices.Clone(tt.dice)
				state.SetAside = slices.Clone(tt.setAside)
				me := state.Players[bot.ID()]
				me.Score, me.RoundScore = tt.score, tt.round

				action, payload := bot.decideMove(state)
				for action == "select" {
					index := payload.(map[string]int)["diceIndex"]
					if err := diceGame.handleSelect(r, SelectActionPayload{DiceIndex: index}); err != nil {
						t.Fatal(err)
					}
					if len(state.SelectedDice) > len(tt.dice) {
						t.Fatalf("selects forever: %v", state.SelectedDice)
					}
					action, payload = bot.decideMove(state)
				}

				if action != "set_aside" {
					t.Fatalf("action %q, want set_aside", action)
				}
				if me.TurnScore != tt.points {
					t.Fatalf("selected dice %v of %v for %d points, want %d", state.SelectedDice, tt.dice, me.TurnScore, tt.points)
				}
				if banks := payload.(map[string]bool)["endTurn"]; banks != tt.banks {
					t.Fatalf("banks: %t, want %t", banks, tt.banks)
				}
				if err := diceGame.handleSetAside(r, false); err != nil {
					t.Fatalf("the bot selected dice it can not set aside: %v", err)
				}
			}
		})
	}
}

func TestBotRollsOnlyFreshDice(t *testing.T) {
	bot := NewDiceGameBot(NewDiceGame(), nil)
	for _, tt := range []struct {
		dice []int
		want string
	}{
		{[]int{}, "roll"},
		{[]int{0, 0, 0}, "roll"},
		{[]int{2, 3, 3, 4, 6, 6}, ""}, // a bust, the server ends the turn
	} {
		if action, _ := bot.decideMove(&GameState{Dice: tt.dice}); action != tt.want {
			t.Errorf("dice %v: action %q, want %q", tt.dice, action, tt.want)
		}
	}
}

func TestBotTakesItsTime(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		if err := dice.Script("1,2,2,3,4,6"); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { dice.Script("") })
		registry := game.NewRegistry()
		diceGame := NewDiceGame()
		registry.RegisterGame(diceGame)
		bot := NewDiceGameBot(diceGame, registry)

		r := room.NewRoom(nil, "dicegame", nil)
		registry.InitializeRoom(t.Context(), r, nil)
		human := client.NewClientMock("human")
		state := r.State().(*GameState)
		if err := r.Run(func() error {
			for _, c := range []interfaces.Client{human, bot} {
				if err := r.Join(c); err != nil {
					return err
				}
				diceGame.OnClientJoin(c, r, interfaces.CreateRoomOptions{PlayerName: c.ID()})
			}
			state.CurrentTurn = bot.ID() // the first player is random
			return nil
		}); err != nil {
			t.Fatal(err)
		}

		for _, step := range []struct {
			move string
			done func() bool
		}{
			{"roll", func() bool { return len(state.Dice) > 0 && state.Dice[0] != 0 }},
			{"select", func() bool { return len(state.SelectedDice) == 1 }},
			{"set aside", func() bool { return len(state.SetAside) == 1 }},
		} {
			done := func() (done bool) {
				synctest.Wait()
				r.Run(func() error { done = step.done(); return nil })
				return done
			}
			time.Sleep(BOT_DELAY*time.Millisecond - 1)
			if done() {
				t.Errorf("%s without a pause", step.move)
			}
			time.Sleep(1)
			if !done() {
				t.Errorf("no %s after the pause", step.move)
			}
		}
		bot.Close()
		time.Sleep(BOT_DELAY * time.Millisecond) // it still thinks about its next move
	})
}
