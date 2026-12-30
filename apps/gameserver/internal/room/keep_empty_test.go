package room

import (
	"errors"
	"testing"
	"testing/synctest"
	"time"

	testgame "gameserver/games/test"
	"gameserver/internal/client"
	"gameserver/internal/game"
	"gameserver/internal/interfaces"
)

func TestHowLongAnEmptyRoomStaysOpen(t *testing.T) {
	for _, tt := range []struct {
		name      string
		set       time.Duration
		staysOpen time.Duration
	}{
		{"usual", 0, 30 * time.Second},
		{"longer", 5 * time.Minute, 5 * time.Minute},
	} {
		t.Run(tt.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				r := NewRoom(nil, "test", nil)
				r.KeepWhenEmpty(tt.set)
				c := client.NewClientMock("a")
				if err := r.Join(c); err != nil {
					t.Fatal(err)
				}
				r.Leave(c)
				time.Sleep(tt.staysOpen - time.Second)
				if r.IsClosed() {
					t.Fatal("closed too early")
				}
				time.Sleep(2 * time.Second)
				if !r.IsClosed() {
					t.Fatal("still open")
				}
			})
		})
	}
}

func TestLongWaitingRoomsMakeWayForNewOnes(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		registry := game.NewRegistry()
		testgame.RegisterTestGame(registry)
		manager := NewRoomManager(registry)
		defer manager.Stop()
		create := func() (*GameRoom, error) {
			r, err := manager.CreateRoom(t.Context(), interfaces.CreateRoomOptions{GameType: "testGame"})
			if err != nil {
				return nil, err
			}
			return r.(*GameRoom), nil
		}
		var rooms []*GameRoom
		for range maxRooms {
			r, err := create()
			if err != nil {
				t.Fatal(err)
			}
			rooms = append(rooms, r)
		}
		waits, back := rooms[0], rooms[1]
		player := client.NewClientMock("back")
		for r, c := range map[*GameRoom]*client.ClientMock{waits: client.NewClientMock("gone"), back: player} {
			r.KeepWhenEmpty(5 * time.Minute)
			if err := r.Join(c); err != nil {
				t.Fatal(err)
			}
			r.Leave(c)
		}

		bot := client.NewBotClient("bot", registry)
		if err := waits.Join(bot); err != nil {
			t.Fatal(err)
		}

		time.Sleep(closeDelay - time.Second)
		if _, err := create(); !errors.Is(err, ErrTooManyRooms) {
			t.Fatalf("a room lost its place within the usual time: %v", err)
		}
		if err := back.Join(player); err != nil {
			t.Fatal(err)
		}
		time.Sleep(2 * time.Second)
		if _, err := create(); err != nil {
			t.Fatalf("a room that only waits takes the place of a new one: %v", err)
		}
		if _, err := manager.GetRoom(waits.ID()); err == nil || !waits.IsClosed() || back.IsClosed() {
			t.Fatal("want only the empty room gone")
		}
		if bot.Context().Err() == nil {
			t.Fatal("the bot of the closed room goes on")
		}
		if _, err := create(); !errors.Is(err, ErrTooManyRooms) {
			t.Fatalf("a room with somebody in it made way: %v", err)
		}
	})
}
