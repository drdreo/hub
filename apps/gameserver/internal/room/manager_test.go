package room

import (
	"context"
	"errors"
	testgame "gameserver/games/test"
	"gameserver/internal/game"
	"gameserver/internal/interfaces"
	"strings"
	"sync"
	"testing"
)

func TestRoomManager(t *testing.T) {
	registry := game.NewRegistry()
	testgame.RegisterTestGame(registry)
	manager := NewRoomManager(registry)

	testCtx := context.Background()
	t.Run("create and get room by ID", func(t *testing.T) {
		room, err := manager.CreateRoom(testCtx, interfaces.CreateRoomOptions{
			GameType: "testGame",
		})

		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}
		if room.ID() == "" {
			t.Error("expected non-empty room ID")
		}
		// Test room retrieval
		found, err := manager.GetRoom(room.ID())
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}
		if found.ID() != room.ID() {
			t.Errorf("expected ID %s, got %s", room.ID(), found.ID())
		}
	})

	t.Run("create room with custom ID", func(t *testing.T) {
		roomId := "test-room-1"
		room, err := manager.CreateRoom(testCtx, interfaces.CreateRoomOptions{
			GameType: "testGame",
			RoomID:   &roomId,
		})
		if err != nil {
			t.Errorf("unexpected error creating room: %v", err)
		}
		if room == nil {
			t.Error("expected room to not be nil")
		}
		if room.ID() != roomId {
			t.Errorf("expected room ID to be %s, got %s", roomId, room.ID())
		}
	})

	t.Run("create room with empty ID", func(t *testing.T) {
		emptyID := ""
		room, err := manager.CreateRoom(testCtx, interfaces.CreateRoomOptions{
			GameType: "testGame",
			RoomID:   &emptyID,
		})
		if err != nil {
			t.Errorf("unexpected error creating room: %v", err)
		}
		if room == nil {
			t.Error("expected room to not be nil")
		}
		if room.ID() == "" {
			t.Error("expected room ID to not be empty")
		}
	})

	t.Run("get non-existent room", func(t *testing.T) {
		room, err := manager.GetRoom("non-existent-id")
		if err == nil {
			t.Error("expected error getting non-existent room, got nil")
		}
		if room != nil {
			t.Error("expected room to be nil")
		}
	})

	t.Run("remove non-existent room", func(t *testing.T) {
		// Should not panic
		manager.RemoveRoom("non-existent-id")
	})

	t.Run("cleanup empty rooms", func(t *testing.T) {
		room, err := manager.CreateRoom(testCtx, interfaces.CreateRoomOptions{
			GameType: "testGame",
		})
		if err != nil {
			t.Errorf("unexpected error creating room: %v", err)
		}
		roomID := room.ID()

		_, err = manager.GetRoom(roomID)
		if err != nil {
			t.Errorf("unexpected error getting room: %v", err)
		}

		// Cleanup should remove empty room
		manager.Cleanup()
		_, err = manager.GetRoom(roomID)
		if err == nil {
			t.Error("expected error getting removed room, got nil")
		}
	})

	t.Run("create room with invalid game type", func(t *testing.T) {
		room, err := manager.CreateRoom(testCtx, interfaces.CreateRoomOptions{
			GameType: "invalid-game",
		})
		if err == nil {
			t.Error("expected error creating room with invalid game type, got nil")
		}
		if room != nil {
			t.Error("expected room to be nil")
		}
	})

	t.Run("concurrent room operations", func(t *testing.T) {
		var wg sync.WaitGroup
		for range 10 {
			wg.Go(func() {
				_, err := manager.CreateRoom(testCtx, interfaces.CreateRoomOptions{
					GameType: "testGame",
				})
				if err != nil {
					t.Errorf("unexpected error in concurrent room creation: %v", err)
				}
			})
		}
		wg.Wait()

		// Verify all rooms were created
		rooms := manager.ListRooms()
		if len(rooms) != 10 {
			t.Errorf("expected 10 rooms, got %d", len(rooms))
		}
	})

}

func TestRoomLimits(t *testing.T) {
	registry := game.NewRegistry()
	testgame.RegisterTestGame(registry)
	manager := NewRoomManager(registry)
	defer manager.Stop()
	create := func(name string) (interfaces.Room, error) {
		return manager.CreateRoom(context.Background(), interfaces.CreateRoomOptions{GameType: "testGame", RoomID: &name})
	}

	// "ü" has two bytes, the limit counts characters
	longest := strings.Repeat("ü", maxNameLength)
	if _, err := create(longest + "ü"); !errors.Is(err, ErrRoomNameTooLong) {
		t.Errorf("expected ErrRoomNameTooLong, got %v", err)
	}
	if _, err := create(longest); err != nil {
		t.Errorf("expected the longest name to work, got %v", err)
	}

	for len(manager.ListRooms()) < maxRooms {
		if _, err := create(""); err != nil {
			t.Fatalf("room %d: %v", len(manager.ListRooms())+1, err)
		}
	}
	if _, err := create(""); !errors.Is(err, ErrTooManyRooms) {
		t.Errorf("expected ErrTooManyRooms, got %v", err)
	}
	if _, err := create(longest); err != nil {
		t.Errorf("expected an existing room to stay available, got %v", err)
	}

	manager.RemoveRoom(longest)
	if _, err := create(""); err != nil {
		t.Errorf("expected space after a room closed, got %v", err)
	}
}
