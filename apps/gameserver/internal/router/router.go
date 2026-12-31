package router

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"gameserver/internal/interfaces"
	"gameserver/internal/protocol"
	"gameserver/internal/safe"
	"gameserver/internal/session"
	"sync"
	"time"

	"github.com/getsentry/sentry-go"
	"github.com/rs/zerolog/log"
)

// roomListInterval is the shortest time between two room list updates of a game type
const roomListInterval = time.Second

// Router handles WebSocket message routing
type Router struct {
	ctx           context.Context
	clientManager interfaces.ClientManager
	roomManager   interfaces.RoomManager
	gameRegistry  interfaces.GameRegistry

	roomListMu      sync.Mutex
	roomListUpdates map[string]*roomListUpdate // by game type
}

// roomListUpdate tracks when a game type gets its room list
type roomListUpdate struct {
	lastSent time.Time
	active   bool // scheduled or being sent. There is only one at a time, so an older list never arrives last.
	changed  bool // the rooms changed since the active update read them
}

// ReconnectPayload the reconnect message
type ReconnectPayload struct {
	ClientID string `json:"clientId"`
	RoomID   string `json:"roomId"`
	Token    string `json:"token"`
	TakeOver bool   `json:"takeOver"`
}

type ReconnectResponse struct {
	RoomID   string `json:"roomId"`
	ClientID string `json:"clientId"`
	GameType string `json:"gameType"`
	Token    string `json:"token,omitempty"` // secret, only for the owner
}

type JoinResponse struct {
	ClientID string `json:"clientId"`
	RoomID   string `json:"roomId"`
	Token    string `json:"token,omitempty"` // secret, only for the owner
}

type RoomListInfo struct {
	RoomId      string `json:"roomId"`
	PlayerCount int    `json:"playerCount"`
	GameStarted bool   `json:"started"`
}

// NewRouter creates a new message router
func NewRouter(ctx context.Context, clientManager interfaces.ClientManager, roomManager interfaces.RoomManager, gameRegistry interfaces.GameRegistry) *Router {
	log.Debug().Msg("creating new router")

	return &Router{
		ctx:             ctx,
		clientManager:   clientManager,
		roomManager:     roomManager,
		gameRegistry:    gameRegistry,
		roomListUpdates: make(map[string]*roomListUpdate),
	}
}

// HandleMessage processes an incoming message from a client
func (r *Router) HandleMessage(client interfaces.Client, messageData []byte) {
	var message protocol.Message
	if err := json.Unmarshal(messageData, &message); err != nil {
		log.Error().Err(err).Msg(ErrMessageInvalid.Error())

		client.Send(protocol.NewErrorResponse("error", ErrMessageInvalid.Error()))
		return
	}

	switch message.Type {
	case "ping":
		// Browsers hide protocol level pings from scripts, so clients check their connection with this one
		client.Send(protocol.NewSuccessResponse("pong", nil))
	case "join_room":
		r.handleJoinRoom(r.ctx, client, message.Data)
	case "leave_room":
		r.handleLeaveRoom(client)
	case "reconnect":
		r.handleReconnect(client, message.Data)
	case "game_action":
		r.handleGameAction(client, message.Data)
	case "add_bot":
		r.handleAddBot(client)
	case "get_room_list":
		r.handleGetRoomList(client, message.Data)
	default:
		// Forward to game-specific handler
		if room := client.Room(); room != nil {
			wasRunning := isRunning(room)
			if err := r.gameRegistry.HandleMessage(client, message.Type, message.Data); err != nil {
				client.Send(protocol.NewErrorResponse("error", err.Error()))
			}
			if isRunning(room) != wasRunning {
				r.BroadcastRoomListChange(room.GameType())
			}
		} else {
			client.Send(protocol.NewErrorResponse("error", "Unknown message type: "+message.Type))
		}
	}
}

// handleCreateRoom creates a new game room
func (r *Router) handleCreateRoom(ctx context.Context, createOptions interfaces.CreateRoomOptions) (interfaces.Room, error) {
	if createOptions.GameType == "" {
		return nil, ErrGameTypeRequired
	}

	log.Debug().Fields(createOptions).Msg("client creating room")

	room, err := r.roomManager.CreateRoom(ctx, createOptions)
	if err != nil {
		return nil, err
	}

	return room, nil
}

// handleJoinRoom joins an existing room
func (r *Router) handleJoinRoom(ctx context.Context, client interfaces.Client, data json.RawMessage) {
	// prevent multi-room joining
	if client.Room() != nil {
		log.Warn().Str("id", client.ID()).Msg("client tried to join room but already in room")
		//client.Send(protocol.NewErrorResponse("join_room_result", ErrClientAlreadyInRoom.Error()))
		response := &JoinResponse{
			ClientID: client.ID(),
			RoomID:   client.Room().ID(),
			Token:    client.Room().Token(client.ID()),
		}

		// trying to auto-reconnect when client tries to join a room
		client.Send(protocol.NewSuccessResponse("reconnect_result", response))
		return
	}

	var joinOptions interfaces.CreateRoomOptions

	if err := json.Unmarshal(data, &joinOptions); err != nil {
		client.Send(protocol.NewErrorResponse("join_room_result", ErrGameOptionsInvalid.Error()))
		return
	}

	if len(joinOptions.PlayerName) == 0 {
		client.Send(protocol.NewErrorResponse("join_room_result", ErrPlayerNameRequired.Error()))
		return
	}

	log.Debug().Fields(joinOptions).Msg("client joining room")

	var room interfaces.Room
	if joinOptions.RoomID == nil {
		log.Info().Msg("Room id not provided, creating new room")
		cr, err := r.handleCreateRoom(ctx, joinOptions)
		room = cr
		if err != nil {
			log.Error().Err(err).Msg("failed to create room")
			client.Send(protocol.NewErrorResponse("join_room_result", err.Error()))
			return
		}
	}

	if room == nil {
		log.Info().Str("id", *joinOptions.RoomID).Msg("Room id provided, getting room")
		tr, err := r.roomManager.GetRoom(*joinOptions.RoomID)
		room = tr
		if err != nil {
			log.Info().Str("id", *joinOptions.RoomID).Msg("Room not found, creating new room with provided id")
			tr, err = r.handleCreateRoom(r.ctx, joinOptions)
			room = tr
			if err != nil {
				log.Error().Err(err).Str("id", *joinOptions.RoomID).Msg("failed to create new room with provided id")
				client.Send(protocol.NewErrorResponse("join_room_result", err.Error()))
				return
			}
		}
	}

	if joinOptions.UseToken {
		room.SetToken(rand.Text(), client.ID())
	}
	err := r.gameRegistry.HandleClientJoin(client, room, joinOptions)
	if err != nil {
		client.Send(protocol.NewErrorResponse("join_room_result", err.Error()))
		return
	}

	response := &JoinResponse{
		ClientID: client.ID(),
		RoomID:   room.ID(),
		Token:    room.Token(client.ID()),
	}

	// Configure Sentry scope for observability (isolated per request)
	sentry.WithScope(func(scope *sentry.Scope) {
		scope.SetTag("game.room", room.ID())
		scope.SetTag("game.type", room.GameType())
		scope.SetTag("client.id", client.ID())
		scope.SetContext("room_info", map[string]any{
			"room_id":   room.ID(),
			"game_type": room.GameType(),
			"client_id": client.ID(),
		})
	})

	log.Info().Str("roomID", room.ID()).Msg("client joined room")

	client.Send(protocol.NewSuccessResponse("join_room_result", response))
	r.BroadcastRoomListChange(room.GameType())
}

// handleLeaveRoom leaves the current room
func (r *Router) handleLeaveRoom(client interfaces.Client) {
	room := client.Room()
	if room == nil {
		log.Warn().Str("id", client.ID()).Msg("client tried to leave room but room is not set")
		client.Send(protocol.NewErrorResponse("leave_room_result", ErrClientWithoutRoom.Error()))
		return
	}
	roomID := room.ID()
	log.Debug().Str("clientID", client.ID()).Str("roomID", roomID).Msg("client leaving room")

	// Notify game about client leave
	err := r.gameRegistry.HandleClientLeave(client, room)
	if err != nil {
		log.Error().Err(err).Msg("failed to notify game about client leave")
		client.Send(protocol.NewErrorResponse("leave_room_result", err.Error()))
		return
	}

	room.Leave(client)
	client.SetRoom(nil)

	// Clear session since player explicitly left
	sessionStore := session.GetSessionStore()
	sessionStore.RemoveSession(client.ID())
	room.RemoveToken(room.Token(client.ID()))

	log.Info().Str("clientId", client.ID()).Str("roomID", roomID).Msg("client left room")

	client.Send(protocol.NewSuccessResponse("leave_room_result", nil))
	r.BroadcastRoomListChange(room.GameType())
}

// HandleDisconnect tells the game that a client lost its connection without leaving
func (r *Router) HandleDisconnect(client interfaces.Client) {
	room := client.Room()
	if room == nil {
		return
	}
	if err := r.gameRegistry.HandleClientDisconnect(client, room); err != nil {
		log.Error().Err(err).Str("clientID", client.ID()).Msg("failed to notify game about lost connection")
	}
	r.BroadcastRoomListChange(room.GameType())
}

// handleReconnect tries to reconnect the new socket to an existing room
func (r *Router) handleReconnect(client interfaces.Client, data json.RawMessage) {
	if client.Room() != nil {
		client.Send(protocol.NewErrorResponse("reconnect_result", ErrClientAlreadyInRoom.Error()))
		return
	}

	var recon ReconnectPayload
	if err := json.Unmarshal(data, &recon); err != nil {
		client.Send(protocol.NewErrorResponse("reconnect_result", err.Error()))
		return
	}

	log.Debug().Str("oldClientID", recon.ClientID).Str("newClientID", client.ID()).Msg("client reconnecting to room")

	sessionStore := session.GetSessionStore()
	roomID := recon.RoomID // knows the token
	if recon.Token == "" {
		sessionData, exists := sessionStore.GetSession(recon.ClientID)
		if !exists {
			log.Warn().Str("clientId", recon.ClientID).Msg(ErrSessionInvalid.Error())
			client.Send(protocol.NewErrorResponse("reconnect_result", ErrSessionInvalid.Error()))
			return
		}

		// The session decides about the room, naming it in the request is optional
		roomID = sessionData.RoomID
		if recon.RoomID != "" && recon.RoomID != roomID {
			log.Warn().Str("recon_room", recon.RoomID).Str("session_room", roomID).Msg("room mismatch")
			client.Send(protocol.NewErrorResponse("reconnect_result", ErrSessionRoomMismatch.Error()))
			return
		}
	}

	targetRoom, err := r.roomManager.GetRoom(roomID)
	if err != nil {
		log.Error().Str("room", roomID).Msg("room not found")
		client.Send(protocol.NewErrorResponse("reconnect_result", "Room not found"))
		return
	}

	// Join room and reconnect
	claim := interfaces.SeatClaim{ClientID: recon.ClientID, Token: recon.Token, TakeOver: recon.TakeOver}
	if err = r.gameRegistry.HandleClientReconnect(client, targetRoom, claim); err != nil {
		log.Error().Str("room", roomID).Err(err).Msg("game failed to reconnect client")
		client.Send(protocol.NewErrorResponse("reconnect_result", err.Error()))
		return
	}

	// Remove the old session. With a token there is none, the room knows the seat.
	if recon.Token == "" {
		sessionStore.RemoveSession(recon.ClientID)
	}

	response := &ReconnectResponse{
		RoomID:   targetRoom.ID(),
		ClientID: client.ID(),
		GameType: targetRoom.GameType(),
		Token:    recon.Token,
	}

	// Configure Sentry scope for observability (isolated per request)
	sentry.WithScope(func(scope *sentry.Scope) {
		scope.SetTag("game.room", targetRoom.ID())
		scope.SetTag("game.type", targetRoom.GameType())
		scope.SetTag("client.id", client.ID())
		scope.SetContext("room_info", map[string]any{
			"room_id":   targetRoom.ID(),
			"game_type": targetRoom.GameType(),
			"client_id": client.ID(),
		})
	})

	log.Info().Str("roomId", targetRoom.ID()).Str("gameType", targetRoom.GameType()).Msg("client reconnected")

	client.Send(protocol.NewSuccessResponse("reconnect_result", response))
	r.BroadcastRoomListChange(targetRoom.GameType())
}

// handleGameAction forwards a game-specific action to the game handler
func (r *Router) handleGameAction(client interfaces.Client, data json.RawMessage) {
	if client.Room() == nil {
		client.Send(protocol.NewErrorResponse("game_action_result", ErrClientWithoutRoom.Error()))
		return
	}

	// Configure Sentry scope for game actions (isolated per request)
	room := client.Room()
	sentry.WithScope(func(scope *sentry.Scope) {
		scope.SetTag("game.room", room.ID())
		scope.SetTag("game.type", room.GameType())
		scope.SetTag("client.id", client.ID())
		scope.SetContext("room_info", map[string]any{
			"room_id":   room.ID(),
			"game_type": room.GameType(),
			"client_id": client.ID(),
		})

		// Execute the game action within this isolated scope
		if err := r.gameRegistry.HandleMessage(client, "game_action", data); err != nil {
			client.Send(protocol.NewErrorResponse("game_action_result", err.Error()))
		}
	})
}

// handleAddBot adds a bot to the current room
func (r *Router) handleAddBot(client interfaces.Client) {
	if client.Room() == nil {
		client.Send(protocol.NewErrorResponse("add_bot_result", ErrClientWithoutRoom.Error()))
		return
	}

	err := r.gameRegistry.HandleAddBot(client, client.Room())
	if err != nil {
		client.Send(protocol.NewErrorResponse("add_bot_result", err.Error()))
		return
	}

	log.Info().Str("roomID", client.Room().ID()).Msg("bot added to room")

	client.Send(protocol.NewSuccessResponse("add_bot_result", nil))
}

// getRoomList generates a list of room information for a specific game type
func (r *Router) getRoomList(gameType string) []RoomListInfo {
	rooms := r.roomManager.GetAllRoomsByGameType(gameType)

	roomList := make([]RoomListInfo, 0)
	for _, room := range rooms {
		roomInfo := RoomListInfo{
			RoomId:      room.ID(),
			PlayerCount: len(room.Clients()),
			GameStarted: isRunning(room),
		}
		roomList = append(roomList, roomInfo)
	}

	return roomList
}

// isRunning reports if a round runs in a room. Games that want to show it give their state this method. It is called
// outside of the events of the room, so that a stuck room does not hold up the list.
func isRunning(room interfaces.Room) bool {
	state, ok := room.State().(interface{ Running() bool })
	return ok && state.Running()
}

// BroadcastRoomListChange informs all clients of a game type about its rooms, at most once per roomListInterval.
// Changes in between are collected into one update at the end of the interval.
func (r *Router) BroadcastRoomListChange(gameType string) {
	r.roomListMu.Lock()
	defer r.roomListMu.Unlock()

	update, exists := r.roomListUpdates[gameType]
	if !exists {
		update = &roomListUpdate{}
		r.roomListUpdates[gameType] = update
	}
	update.changed = true
	if update.active {
		return // it includes this change, or schedules the next update if it already read the rooms
	}
	update.active = true
	time.AfterFunc(roomListInterval-time.Since(update.lastSent), func() {
		safe.Do("room list update", func() error {
			r.sendRoomList(gameType)
			return nil
		})
	})
}

// sendRoomList sends the current room list to all clients of a game type
func (r *Router) sendRoomList(gameType string) {
	r.roomListMu.Lock()
	update := r.roomListUpdates[gameType]
	update.changed = false // before reading the rooms, so that a change from here on leads to another update
	r.roomListMu.Unlock()

	defer func() { // also runs if sending panics
		r.roomListMu.Lock()
		update.lastSent = time.Now()
		update.active = false
		changed := update.changed
		r.roomListMu.Unlock()
		if changed {
			r.BroadcastRoomListChange(gameType)
		}
	}()

	// find all clients that are connected to a certain game type and inform them of the room list change
	roomList := r.getRoomList(gameType)
	response := protocol.NewSuccessResponse("room_list_update", roomList)

	gameClients := r.clientManager.GetClientsByGameType(gameType)
	r.BroadcastTo(response, gameClients)
}

// handleGetRoomList sends the current room list for a game type to the requesting client
func (r *Router) handleGetRoomList(client interfaces.Client, data json.RawMessage) {
	var request struct {
		GameType string `json:"gameType"`
	}

	if err := json.Unmarshal(data, &request); err != nil {
		client.Send(protocol.NewErrorResponse("get_room_list_result", "Invalid request format"))
		return
	}

	if request.GameType == "" {
		client.Send(protocol.NewErrorResponse("get_room_list_result", "Game type is required"))
		return
	}

	roomList := r.getRoomList(request.GameType)
	response := protocol.NewSuccessResponse("room_list_update", roomList)
	client.Send(response)
}

// BroadcastTo sends a message to specific clients
func (r *Router) BroadcastTo(message *protocol.Response, clients []interfaces.Client) {
	for _, client := range clients {
		client.Send(message)
	}
}

// Error definitions
var (
	ErrClientAlreadyInRoom = errors.New("client is already in a room")
	ErrClientWithoutRoom   = errors.New("client is not in a room")
	ErrSessionInvalid      = errors.New("session expired or not found")
	ErrSessionRoomMismatch = errors.New("session belongs to another room")
	ErrMessageInvalid      = errors.New("invalid message format")

	ErrGameTypeRequired   = errors.New("game type is required")
	ErrGameOptionsInvalid = errors.New("game options are invalid")
	ErrPlayerNameRequired = errors.New("player name is required")
)
