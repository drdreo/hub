package router

import (
	"context"
	"errors"
	"fmt"
	testgame "gameserver/games/test"
	"gameserver/internal/client"
	"gameserver/internal/game"
	"gameserver/internal/interfaces"
	"gameserver/internal/protocol"
	"gameserver/internal/room"
	"gameserver/internal/session"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"
)

func TestRouter(t *testing.T) {
	session.InitGlobalStore(2)

	testCtx := context.Background()
	registry := game.NewRegistry()
	testgame.RegisterTestGame(registry)
	clientManager := client.NewManager()
	roomManager := room.NewRoomManager(registry)
	router := NewRouter(testCtx, clientManager, roomManager, registry)

	t.Run("invalid message format", func(t *testing.T) {
		client1 := client.NewClientMock("test1")
		router.HandleMessage(client1, []byte("invalid json"))

		messages := client1.GetSentMessages()
		if len(messages) != 1 {
			t.Errorf("expected 1 error message, got %d", len(messages))
		}
		if messages[0].Type != "error" {
			t.Errorf("expected error message type, got %s", messages[0].Type)
		}
	})

	t.Run("create room with invalid options", func(t *testing.T) {
		client1 := client.NewClientMock("test1")
		msgData := CreateMessage("create_room", map[string]any{
			"invalid": "json",
		})
		router.HandleMessage(client1, msgData)

		messages := client1.GetSentMessages()
		if len(messages) != 1 {
			t.Errorf("expected 1 error message, got %d", len(messages))
		}
		response := messages[0]
		if response.Success != false {
			t.Errorf("expected success to be false, got %t", response.Success)
		}
		if response.Type != "error" {
			t.Errorf("expected error message type, got %s", messages[0].Type)
		}
	})

	t.Run("create room with missing game type", func(t *testing.T) {
		client1 := client.NewClientMock("test1")
		msgData := CreateMessage("join_room", nil)
		router.HandleMessage(client1, msgData)

		messages := client1.GetSentMessages()
		if len(messages) != 1 {
			t.Errorf("expected 1 error message, got %d", len(messages))
		}
		response := messages[0]
		if response.Success != false {
			t.Errorf("expected success to be false, got %t", response.Success)
		}
		if response.Type != "join_room_result" {
			t.Errorf("expected error message type, got %s", messages[0].Type)
		}
	})

	t.Run("create and join room flow", func(t *testing.T) {
		client1 := client.NewClientMock("client1")
		msg := CreateMessage("join_room", map[string]any{
			"gameType":   "testGame",
			"playerName": "tester-1",
		})
		router.HandleMessage(client1, msg)
		// Verify create room response
		messages := client1.GetSentMessages()
		if len(messages) != 1 {
			t.Errorf("expected 1 message, got %d", len(messages))
		}
		if messages[0].Type != "join_room_result" {
			t.Errorf("expected join_room_result, got %s", messages[0].Type)
		}

		// Get room ID from response
		response := messages[0].Data.(*JoinResponse)
		roomID := response.RoomID

		// Create second client and join room
		client2 := client.NewClientMock("client2")
		msg = CreateMessage("join_room", map[string]any{
			"roomId":     roomID,
			"playerName": "tester-2",
		})
		router.HandleMessage(client2, msg)

		// Verify join room response
		messages = client2.GetSentMessages()
		if len(messages) != 1 {
			t.Errorf("expected 1 message, got %d", len(messages))
		}
		if messages[0].Type != "join_room_result" {
			t.Errorf("expected join_room_result, got %s", messages[0].Type)
		}
	})

	t.Run("leave room flow", func(t *testing.T) {
		client1 := client.NewClientMock("client3")
		msg := CreateMessage("create_room", map[string]any{
			"gameType": "testGame",
		})
		router.HandleMessage(client1, msg)

		client1.ClearMessages()

		msg = CreateMessage("leave_room", nil)
		router.HandleMessage(client1, msg)

		// Verify leave room response
		messages := client1.GetSentMessages()
		if len(messages) != 1 {
			t.Errorf("expected 1 message, got %d", len(messages))
		}
		if messages[0].Type != "leave_room_result" {
			t.Errorf("expected leave_room_result, got %s", messages[0].Type)
		}
	})

	t.Run("successful reconnect flow", func(t *testing.T) {
		client1 := client.NewClientMock("client6")

		msg := CreateMessage("join_room", map[string]any{
			"gameType":   "testGame",
			"playerName": "tester-1",
		})
		router.HandleMessage(client1, msg)

		// Get client1's response to extract room ID
		joinResponse := client1.GetSentMessages()[0]
		respData := joinResponse.Data.(*JoinResponse)
		roomID := respData.RoomID
		client1ID := respData.ClientID

		// Simulate client1 closing its connection, which triggers session storage
		client1.Close()

		client1.ClearMessages()

		// Create a new client for reconnection
		client2 := client.NewClientMock("client7")
		reconnectMsg := CreateMessage("reconnect", map[string]any{
			"clientId": client1ID,
			"roomID":   roomID,
		})
		router.HandleMessage(client2, reconnectMsg)

		// Verify reconnect response
		messages := client2.GetSentMessages()
		if len(messages) != 1 {
			t.Errorf("expected 1 message, got %d", len(messages))
		}

		reconnectResponse := messages[0]
		if reconnectResponse.Type != "reconnect_result" {
			t.Errorf("expected reconnect_result, got %s", reconnectResponse.Type)
		}
		if !reconnectResponse.Success {
			t.Errorf("reconnect should succeed but got failure: %v", reconnectResponse.Data)
		}

		// Verify the response data contains expected fields
		reconResp := reconnectResponse.Data.(*ReconnectResponse)
		if reconResp.RoomID != roomID {
			t.Errorf("reconnect response has wrong roomId, got %v, expected %s", reconResp.RoomID, roomID)
		}
		if reconResp.GameType != "testGame" {
			t.Errorf("reconnect response has wrong gameType, got %v, expected %s", reconResp.GameType, "testGame")
		}
	})

	t.Run("reconnect flow of foreign client should fail", func(t *testing.T) {
		client1 := client.NewClientMock("client4")
		msg := CreateMessage("join_room", map[string]any{
			"gameType":   "testGame",
			"playerName": "tester-1",
		})

		router.HandleMessage(client1, msg)

		// Get room ID from response
		joinResp := client1.GetSentMessages()[0].Data.(*JoinResponse)
		roomID := joinResp.RoomID

		// Create new client for reconnection
		client2 := client.NewClientMock("client5")
		reconnectMsg := CreateMessage("reconnect", map[string]any{
			"clientId": client1.ID(),
			"roomID":   roomID,
		})
		router.HandleMessage(client2, reconnectMsg)

		// Verify reconnect response
		messages := client2.GetSentMessages()
		if len(messages) != 1 {
			t.Errorf("expected 1 message, got %d", len(messages))
		}
		if messages[0].Success != false {
			t.Errorf("expected reconnect_result sucess to be false, got %s", messages[0].Type)
		}
		if messages[0].Type != "reconnect_result" {
			t.Errorf("expected reconnect_result, got %s", messages[0].Type)
		}
	})

	t.Run("add bot flow", func(t *testing.T) {
		client1 := client.NewClientMock("client9")
		joinMsg := CreateMessage("join_room", map[string]any{
			"gameType":   "testGame",
			"playerName": "tester-1",
		})
		router.HandleMessage(client1, joinMsg)

		// Clear messages from join
		client1.ClearMessages()

		addBotMsg := CreateMessage("add_bot", nil)
		router.HandleMessage(client1, addBotMsg)

		// Check the response
		messages := client1.GetSentMessages()
		if len(messages) < 1 {
			t.Errorf("expected at least 1 message after adding bot, got %d", len(messages))
			return
		}

		// Find the add_bot_result message
		var botResponse *protocol.Response
		for _, msg := range messages {
			if msg.Type == "add_bot_result" {
				botResponse = msg
				break
			}
		}

		if botResponse.Type == "" {
			t.Errorf("expected add_bot_result message not found in responses")
			return
		}

		if !botResponse.Success {
			t.Errorf("add_bot should succeed but got failure. Error: %s", botResponse.Error)
		}
	})

	t.Run("game action without room should fail", func(t *testing.T) {
		clientF := client.NewClientMock("client_no_room")

		msg := CreateMessage("game_action", map[string]any{
			"action": "test_action",
		})
		router.HandleMessage(clientF, msg)

		messages := clientF.GetSentMessages()
		if len(messages) != 1 {
			t.Errorf("expected 1 error message, got %d", len(messages))
		}

		response := messages[0]
		if response.Success != false {
			t.Errorf("expected game action to fail, got success")
		}
		if response.Type != "game_action_result" {
			t.Errorf("expected game_action_result, got %s", response.Type)
		}
	})

	t.Run("add bot without room should fail", func(t *testing.T) {
		clientF := client.NewClientMock("client_no_room_bot")

		msg := CreateMessage("add_bot", nil)
		router.HandleMessage(clientF, msg)

		messages := clientF.GetSentMessages()
		if len(messages) != 1 {
			t.Errorf("expected 1 error message, got %d", len(messages))
		}

		response := messages[0]
		if response.Success != false {
			t.Errorf("expected add bot to fail, got success")
		}
		if response.Type != "add_bot_result" {
			t.Errorf("expected add_bot_result, got %s", response.Type)
		}
	})
}

// refusingGame accepts nobody back
type refusingGame struct {
	*testgame.TestGame
	panics bool
}

func (g *refusingGame) OnClientReconnect(client interfaces.Client, room interfaces.Room, _ string) error {
	if g.panics {
		panic("reconnect")
	}
	return errors.New("no player found with provided ID")
}

func TestRefusedReconnectLeavesTheRoom(t *testing.T) {
	tests := []struct {
		name string
		game interfaces.Game
		room string // where the client wants to reconnect to
	}{
		{"by the game", &refusingGame{TestGame: testgame.NewTestGame()}, "own"},
		{"by a panic of the game", &refusingGame{TestGame: testgame.NewTestGame(), panics: true}, "own"},
		{"because the session is for another room", testgame.NewTestGame(), "other"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			session.InitGlobalStore(900)
			registry := game.NewRegistry()
			registry.RegisterGame(tt.game)
			roomManager := room.NewRoomManager(registry)
			defer roomManager.Stop()
			router := NewRouter(context.Background(), client.NewManager(), roomManager, registry)
			join := func(c *client.ClientMock, roomID string) {
				router.HandleMessage(c, CreateMessage("join_room", map[string]any{
					"gameType": "testGame", "playerName": "p", "roomId": roomID,
				}))
			}

			join(client.NewClientMock("opponent"), tt.room)
			dropped := client.NewClientMock("dropped")
			join(dropped, "own")
			dropped.Close()
			dropped.Room().Leave(dropped)

			back := client.NewClientMock("back")
			router.HandleMessage(back, CreateMessage("reconnect", map[string]any{
				"clientId": "dropped", "roomId": tt.room,
			}))

			messages := back.GetSentMessages()
			if len(messages) != 1 || messages[0].Type != "reconnect_result" || messages[0].Success || messages[0].Error == "" {
				t.Fatalf("expected one failed reconnect_result, got %+v", messages)
			}
			if back.Room() != nil {
				t.Error("expected the client to have no room")
			}
			target, err := roomManager.GetRoom(tt.room)
			if err != nil {
				t.Fatal(err)
			}
			target.Broadcast(protocol.NewSuccessResponse("game_state", nil))
			if got := len(back.GetSentMessages()); got != 1 {
				t.Errorf("expected no messages of the room, got %d", got-1)
			}

			back.ClearMessages()
			join(back, tt.room)
			if messages := back.GetSentMessages(); len(messages) == 0 || messages[0].Type != "join_room_result" || !messages[0].Success {
				t.Errorf("expected the client to join normally afterwards, got %+v", messages)
			}
		})
	}
}

func TestJoinWithLongRoomNameFails(t *testing.T) {
	registry := game.NewRegistry()
	testgame.RegisterTestGame(registry)
	roomManager := room.NewRoomManager(registry)
	defer roomManager.Stop()
	router := NewRouter(context.Background(), client.NewManager(), roomManager, registry)

	c := client.NewClientMock("c")
	router.HandleMessage(c, CreateMessage("join_room", map[string]any{
		"gameType": "testGame", "playerName": "p", "roomId": strings.Repeat("x", 1000),
	}))

	messages := c.GetSentMessages()
	if len(messages) != 1 || messages[0].Type != "join_room_result" || messages[0].Error != room.ErrRoomNameTooLong.Error() {
		t.Errorf("expected join_room_result with %q, got %+v", room.ErrRoomNameTooLong, messages)
	}
}

func TestRoomListUpdatesAreThrottled(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		registry := game.NewRegistry()
		testgame.RegisterTestGame(registry)
		clientManager := client.NewManager()
		roomManager := room.NewRoomManager(registry)
		defer roomManager.Stop()
		router := NewRouter(t.Context(), clientManager, roomManager, registry)
		roomManager.SetRoomListChangeCallback(router.BroadcastRoomListChange)
		lobby := client.NewClientMock("lobby")
		clientManager.RegisterClient(lobby, "testGame")

		createRooms := func(prefix string, count int) {
			for i := range count {
				name := fmt.Sprintf("%s-%d", prefix, i)
				options := interfaces.CreateRoomOptions{GameType: "testGame", RoomID: &name}
				if _, err := roomManager.CreateRoom(t.Context(), options); err != nil {
					t.Fatal(err)
				}
			}
		}
		expect := func(when string, updates, rooms int) {
			t.Helper()
			synctest.Wait()
			messages := lobby.GetSentMessages()
			if len(messages) != updates {
				t.Fatalf("%s: expected %d updates, got %d", when, updates, len(messages))
			}
			if got := len(messages[updates-1].Data.([]RoomListInfo)); got != rooms {
				t.Errorf("%s: expected %d rooms in the last update, got %d", when, rooms, got)
			}
		}

		createRooms("first", 1)
		expect("after the first change", 1, 1)
		createRooms("second", 20)
		expect("right after more changes", 1, 1)
		time.Sleep(roomListInterval)
		expect("one interval later", 2, 21)
		time.Sleep(10 * roomListInterval)
		expect("without changes", 2, 21)
		createRooms("third", 1)
		expect("after a quiet time", 3, 22)
	})
}

// slowClient takes a while to accept its first message
type slowClient struct {
	*client.ClientMock
	slept atomic.Bool
}

func (c *slowClient) Send(message *protocol.Response) error {
	if c.slept.CompareAndSwap(false, true) {
		time.Sleep(3 * roomListInterval)
	}
	return c.ClientMock.Send(message)
}

func TestSlowRoomListUpdateDoesNotReplaceANewerOne(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		registry := game.NewRegistry()
		testgame.RegisterTestGame(registry)
		clientManager := client.NewManager()
		roomManager := room.NewRoomManager(registry)
		defer roomManager.Stop()
		router := NewRouter(t.Context(), clientManager, roomManager, registry)
		roomManager.SetRoomListChangeCallback(router.BroadcastRoomListChange)
		lobby := &slowClient{ClientMock: client.NewClientMock("lobby")}
		clientManager.RegisterClient(lobby, "testGame")

		for _, name := range []string{"first", "second", "third"} {
			options := interfaces.CreateRoomOptions{GameType: "testGame", RoomID: &name}
			if _, err := roomManager.CreateRoom(t.Context(), options); err != nil {
				t.Fatal(err)
			}
			time.Sleep(roomListInterval / 2) // the first update is still being sent
			synctest.Wait()
		}
		time.Sleep(10 * roomListInterval)
		synctest.Wait()

		messages := lobby.GetSentMessages()
		if got := len(messages[len(messages)-1].Data.([]RoomListInfo)); got != 3 {
			t.Errorf("expected 3 rooms in the last update, got %d", got)
		}
	})
}

// failingClient panics on its first message
type failingClient struct {
	*client.ClientMock
	fail sync.Once
}

func (c *failingClient) Send(message *protocol.Response) error {
	c.fail.Do(func() { panic("send") })
	return c.ClientMock.Send(message)
}

func TestRoomListUpdatesContinueAfterAPanic(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		registry := game.NewRegistry()
		testgame.RegisterTestGame(registry)
		clientManager := client.NewManager()
		roomManager := room.NewRoomManager(registry)
		defer roomManager.Stop()
		router := NewRouter(t.Context(), clientManager, roomManager, registry)
		lobby := &failingClient{ClientMock: client.NewClientMock("lobby")}
		clientManager.RegisterClient(lobby, "testGame")

		router.BroadcastRoomListChange("testGame")
		synctest.Wait()
		router.BroadcastRoomListChange("testGame")
		time.Sleep(roomListInterval)
		synctest.Wait()
		if got := len(lobby.GetSentMessages()); got != 1 {
			t.Errorf("expected 1 update after the failed one, got %d", got)
		}
	})
}
