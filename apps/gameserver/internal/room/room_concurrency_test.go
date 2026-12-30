package room

import (
	"gameserver/games/dicegame"
	"gameserver/internal/game"
	"gameserver/internal/interfaces"
	"sync"
	"sync/atomic"
	"testing"
)

// TestConcurrentStateAccess tests that concurrent access to room state is safe
// Run with: go test -race ./internal/room
func TestConcurrentStateAccess(t *testing.T) {
	registry := game.NewRegistry()
	dicegame.RegisterDiceGame(registry)
	manager := NewRoomManager(registry)

	// Create a room with dice game
	testRoom := NewRoom(manager, "dicegame", nil)

	// Initialize game state
	initialState := &dicegame.GameState{
		Players:      make(map[string]*dicegame.Player),
		Started:      false,
		Dice:         make([]int, 6),
		SelectedDice: make([]int, 0),
		SetAside:     make([]int, 0),
		TargetScore:  10000,
	}

	// Add test players
	for i := range 5 {
		playerID := string(rune('A' + i))
		initialState.Players[playerID] = &dicegame.Player{
			ID:    playerID,
			Name:  "Player " + playerID,
			Score: 0,
		}
	}

	testRoom.SetState(initialState)

	// Test 1: Concurrent reads should be safe
	t.Run("ConcurrentReads", func(t *testing.T) {
		var wg sync.WaitGroup
		iterations := 100

		for range iterations {
			wg.Go(func() {
				state := testRoom.State().(*dicegame.GameState)
				// Just read the state
				_ = state.Players
				_ = state.Dice
			})
		}

		wg.Wait()
	})

	// Test 2: Concurrent writes as room events
	t.Run("ConcurrentWritesInRun", func(t *testing.T) {
		var wg sync.WaitGroup
		iterations := 100

		for i := range iterations {
			wg.Add(1)
			go func(playerIndex int) {
				defer wg.Done()

				// Game handlers only touch the state inside Run
				testRoom.Run(func() error {
					state := testRoom.State().(*dicegame.GameState)
					playerID := string(rune('A' + (playerIndex % 5)))
					if player, exists := state.Players[playerID]; exists {
						player.Score += 10
					}
					testRoom.SetState(state)
					return nil
				})
			}(i)
		}

		wg.Wait()

		// Events run one at a time, so no update is lost
		finalState := testRoom.State().(*dicegame.GameState)
		for id, player := range finalState.Players {
			if want := iterations / 5 * 10; player.Score != want {
				t.Errorf("player %s: expected score %d, got %d", id, want, player.Score)
			}
		}
	})
}

// TestConcurrentStateAccessSimulatingRealGame simulates real game message handling
func TestConcurrentStateAccessSimulatingRealGame(t *testing.T) {
	registry := game.NewRegistry()
	dicegame.RegisterDiceGame(registry)
	manager := NewRoomManager(registry)

	testRoom := NewRoom(manager, "dicegame", nil)

	// Initialize game state
	initialState := &dicegame.GameState{
		Players:      make(map[string]*dicegame.Player),
		Started:      true,
		CurrentTurn:  "player1",
		Dice:         []int{1, 2, 3, 4, 5, 6},
		SelectedDice: make([]int, 0),
		SetAside:     make([]int, 0),
		TargetScore:  10000,
	}

	initialState.Players["player1"] = &dicegame.Player{
		ID:    "player1",
		Name:  "Player 1",
		Score: 0,
	}
	initialState.Players["player2"] = &dicegame.Player{
		ID:    "player2",
		Name:  "Player 2",
		Score: 0,
	}

	testRoom.SetState(initialState)

	// Simulate multiple clients sending messages concurrently
	t.Run("SimulateRealGameMessages", func(t *testing.T) {
		var wg sync.WaitGroup
		messageCount := 100
		var processedMessages atomic.Int32

		// Simulate game message handlers being called concurrently
		for i := range messageCount {
			wg.Add(1)
			go func(msgNum int) {
				defer wg.Done()

				// Simulate a game action handler (like handleRoll or handleSelect)
				testRoom.Run(func() error {
					simulateGameAction(testRoom, msgNum%2 == 0)
					return nil
				})
				processedMessages.Add(1)
			}(i)
		}

		wg.Wait()

		t.Logf("Processed %d messages concurrently", processedMessages.Load())
		finalState := testRoom.State().(*dicegame.GameState)
		for _, id := range []string{"player1", "player2"} {
			if want := messageCount / 2 * 10; finalState.Players[id].Score != want {
				t.Errorf("%s: expected score %d, got %d", id, want, finalState.Players[id].Score)
			}
		}
	})
}

// simulateGameAction mimics the pattern used in actual game handlers
func simulateGameAction(room interfaces.Room, isPlayer1 bool) {
	// This mimics the pattern from dicegame.handleRoll
	state := room.State().(*dicegame.GameState)

	// Simulate some game logic
	playerID := "player1"
	if !isPlayer1 {
		playerID = "player2"
	}

	if player, exists := state.Players[playerID]; exists {
		player.TurnScore += 10
		player.Score += 10
	}

	// Modify dice (simulating a roll)
	state.Dice = []int{1, 2, 3, 4, 5, 6}
	state.SelectedDice = make([]int, 0)

	room.SetState(state)
}

// TestStateIsolationBetweenRooms ensures that different rooms don't interfere
func TestStateIsolationBetweenRooms(t *testing.T) {
	registry := game.NewRegistry()
	dicegame.RegisterDiceGame(registry)
	manager := NewRoomManager(registry)

	// Create multiple rooms
	room1 := NewRoom(manager, "dicegame", nil)
	room2 := NewRoom(manager, "dicegame", nil)
	room3 := NewRoom(manager, "dicegame", nil)

	// Initialize each with different state
	for i, room := range []*GameRoom{room1, room2, room3} {
		state := &dicegame.GameState{
			Players:      make(map[string]*dicegame.Player),
			Started:      false,
			Dice:         make([]int, 6),
			SelectedDice: make([]int, 0),
			SetAside:     make([]int, 0),
			TargetScore:  10000 * (i + 1), // Different target scores
		}
		state.Players["A"] = &dicegame.Player{
			ID:    "A",
			Name:  "Player A",
			Score: i * 1000, // Different initial scores
		}
		room.SetState(state)
	}

	// Concurrently modify all rooms
	var wg sync.WaitGroup
	iterations := 50

	for range iterations {
		for _, room := range []*GameRoom{room1, room2, room3} {
			wg.Add(1)
			go func(r *GameRoom) {
				defer wg.Done()

				r.Run(func() error {
					state := r.State().(*dicegame.GameState)
					state.Players["A"].Score += 10
					r.SetState(state)
					return nil
				})
			}(room)
		}
	}

	wg.Wait()

	// Verify each room maintained its own state
	state1 := room1.State().(*dicegame.GameState)
	state2 := room2.State().(*dicegame.GameState)
	state3 := room3.State().(*dicegame.GameState)

	t.Logf("Room 1 - Target: %d, Score: %d", state1.TargetScore, state1.Players["A"].Score)
	t.Logf("Room 2 - Target: %d, Score: %d", state2.TargetScore, state2.Players["A"].Score)
	t.Logf("Room 3 - Target: %d, Score: %d", state3.TargetScore, state3.Players["A"].Score)

	if state1.TargetScore != 10000 || state2.TargetScore != 20000 || state3.TargetScore != 30000 {
		t.Error("Room states were not properly isolated")
	}
}

// BenchmarkConcurrentStateAccess benchmarks the performance of concurrent state access
func BenchmarkConcurrentStateAccess(b *testing.B) {
	registry := game.NewRegistry()
	dicegame.RegisterDiceGame(registry)
	manager := NewRoomManager(registry)

	testRoom := NewRoom(manager, "dicegame", nil)

	initialState := &dicegame.GameState{
		Players:      make(map[string]*dicegame.Player),
		Started:      false,
		Dice:         make([]int, 6),
		SelectedDice: make([]int, 0),
		SetAside:     make([]int, 0),
		TargetScore:  10000,
	}
	initialState.Players["A"] = &dicegame.Player{ID: "A", Name: "Player A", Score: 0}
	testRoom.SetState(initialState)

	b.ResetTimer()

	b.RunParallel(func(pb *testing.PB) {
		for pb.Next() {
			testRoom.Run(func() error {
				state := testRoom.State().(*dicegame.GameState)
				state.Players["A"].Score += 1
				testRoom.SetState(state)
				return nil
			})
		}
	})
}
