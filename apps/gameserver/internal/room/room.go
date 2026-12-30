package room

import (
	"cmp"
	"errors"
	"gameserver/internal/interfaces"
	"gameserver/internal/protocol"
	"gameserver/internal/safe"
	"maps"
	"sync"
	"time"

	"github.com/rs/zerolog/log"

	"github.com/google/uuid"
)

// closeDelay is how long a room without humans waits for somebody to reconnect
const closeDelay = 30 * time.Second

// GameRoom implements the Room interface.
//
// It has two locks:
//   - events runs game events one at a time. A slow or stuck event only holds up its own room.
//   - mu guards the fields below it. It is only held to read or write them, never while calling a client,
//     the manager or a game. Whoever holds another lock can therefore always use the room.
type GameRoom struct {
	id       string
	gameType string
	manager  interfaces.RoomManager

	events sync.Mutex

	mu      sync.RWMutex
	clients map[string]interfaces.Client
	tokens  map[string]string // token -> client ID
	state   any
	closed  bool

	closeTimer *time.Timer   // handling delayed room closure
	keepEmpty  time.Duration // instead of closeDelay, if set
	emptySince time.Time     // when closeTimer started
}

// NewRoom creates a new game room
func NewRoom(manager interfaces.RoomManager, gameType string, roomId *string) *GameRoom {
	var id string
	if roomId == nil || len(*roomId) == 0 {
		id = uuid.New().String()
	} else {
		id = *roomId
	}

	return &GameRoom{
		id:       id,
		gameType: gameType,
		clients:  make(map[string]interfaces.Client),
		tokens:   make(map[string]string),
		manager:  manager,
		closed:   false,
	}
}

// ID returns the room's unique ID
func (room *GameRoom) ID() string {
	return room.id
}

// GameType returns the room's game type
func (room *GameRoom) GameType() string {
	return room.gameType
}

// IsClosed returns the room's closed status
func (room *GameRoom) IsClosed() bool {
	room.mu.RLock()
	defer room.mu.RUnlock()
	return room.closed
}

// Run executes fn as the only running game event of this room.
// If fn panics, the event is dropped and the room and all other rooms keep running.
func (room *GameRoom) Run(fn func() error) error {
	room.events.Lock()
	defer room.events.Unlock()
	return safe.Do("room "+room.gameType, fn)
}

// After runs fn as a game event once delay has passed, unless the room closed by then
func (room *GameRoom) After(delay time.Duration, fn func()) {
	time.AfterFunc(delay, func() {
		room.Run(func() error {
			if !room.IsClosed() {
				fn()
			}
			return nil
		})
	})
}

// Join adds a client to the room
func (room *GameRoom) Join(client interfaces.Client) error {
	log.Debug().Str("roomId", room.ID()).Str("clientId", client.ID()).Msg("client joining")

	if room.IsClosed() {
		return ErrRoomClosed
	}

	// Leave the old room if it was different
	oldRoom := client.Room()
	if oldRoom != nil && oldRoom.ID() != room.id {
		oldRoom.Leave(client)
	}

	room.mu.Lock()
	if room.closed {
		room.mu.Unlock()
		return ErrRoomClosed
	}
	room.clients[client.ID()] = client
	// If this is a human client and we have a pending close timer, cancel it
	if !client.IsBot() && room.closeTimer != nil {
		log.Debug().Str("roomId", room.ID()).Msg("stoping room close timer")
		room.closeTimer.Stop()
		room.closeTimer = nil
	}
	room.mu.Unlock()

	client.SetRoom(room)

	// Notify other clients about the new joiner
	joinMessage := protocol.NewSuccessResponse("client_joined", interfaces.M{
		"clientId": client.ID(),
	})

	room.Broadcast(joinMessage, client)

	return nil
}

// Leave removes a client from the room
func (room *GameRoom) Leave(client interfaces.Client) {
	room.mu.Lock()
	_, exists := room.clients[client.ID()]
	delete(room.clients, client.ID())
	// Close room if no human clients remain
	if !room.hasHumanClients() {
		room.scheduleClose()
	}
	room.mu.Unlock()

	if exists {
		// Notify other clients about the departure
		leaveMessage := protocol.NewSuccessResponse("client_left", interfaces.M{
			"clientId": client.ID(),
		})

		room.Broadcast(leaveMessage)
	}
}

// SendTo sends a message to the specific client with clientId
func (room *GameRoom) SendTo(message *protocol.Response, clientId string) {
	room.mu.RLock()
	client, ok := room.clients[clientId]
	room.mu.RUnlock()

	if ok {
		client.Send(message)
	}
}

// Broadcast sends a message to all clients in the room except excluded ones
func (room *GameRoom) Broadcast(message *protocol.Response, exclude ...interfaces.Client) {
	excludeMap := make(map[string]bool)
	for _, client := range exclude {
		excludeMap[client.ID()] = true
	}

	for _, client := range room.Clients() {
		if !excludeMap[client.ID()] {
			client.Send(message)
		}
	}
}

// BroadcastTo sends a message to specific clients in the room
func (room *GameRoom) BroadcastTo(message *protocol.Response, clients ...interfaces.Client) {
	for _, client := range clients {
		client.Send(message)
	}
}

// Clients returns a map of clients in the room
func (room *GameRoom) Clients() map[string]interfaces.Client {
	room.mu.RLock()
	defer room.mu.RUnlock()

	return maps.Clone(room.clients)
}

// SetToken makes token the only way back to the seat of a client. A known token moves to the new client.
// Tokens are secret: only send them to their owner, and never log them.
func (room *GameRoom) SetToken(token, clientID string) {
	room.mu.Lock()
	defer room.mu.Unlock()
	room.tokens[token] = clientID
}

// Token returns the token of a client, or "" if it has none
func (room *GameRoom) Token(clientID string) string {
	room.mu.RLock()
	defer room.mu.RUnlock()
	for token, owner := range room.tokens {
		if owner == clientID {
			return token
		}
	}
	return ""
}

// TokenOwner returns the ID of the client with this token, or "" if nobody has it
func (room *GameRoom) TokenOwner(token string) string {
	room.mu.RLock()
	defer room.mu.RUnlock()
	return room.tokens[token]
}

// RemoveToken makes a token invalid
func (room *GameRoom) RemoveToken(token string) {
	room.mu.Lock()
	defer room.mu.Unlock()
	delete(room.tokens, token)
}

// State returns the room's current state
func (room *GameRoom) State() any {
	room.mu.RLock()
	defer room.mu.RUnlock()
	return room.state
}

// SetState updates the room's state
func (room *GameRoom) SetState(state any) {
	room.mu.Lock()
	defer room.mu.Unlock()
	room.state = state
}

// KeepWhenEmpty sets how long the room waits for somebody to reconnect the next time it is empty. 0 is the usual time.
// A room that waits longer than usual makes way when the server is full.
// It is optional for games, so it is not part of the Room interface.
func (room *GameRoom) KeepWhenEmpty(d time.Duration) {
	room.mu.Lock()
	defer room.mu.Unlock()
	room.keepEmpty = d
}

// ClosesSoon reports if the room is empty and waits for its close timer
func (room *GameRoom) ClosesSoon() bool {
	room.mu.RLock()
	defer room.mu.RUnlock()
	return room.closeTimer != nil
}

// scheduleClose starts the close timer. room.mu must be held.
func (room *GameRoom) scheduleClose() {
	// If we're already pending closure, don't reset
	if room.closeTimer != nil || room.closed {
		return
	}

	log.Debug().Str("roomId", room.ID()).Msg("room scheduled for closing")
	room.emptySince = time.Now()
	room.closeTimer = time.AfterFunc(cmp.Or(room.keepEmpty, closeDelay), room.closeIfEmpty)
}

// makeWay closes the room if it is only open because it waits longer than usual. The caller has to call shutdown then.
func (room *GameRoom) makeWay() bool {
	room.mu.Lock()
	defer room.mu.Unlock()
	if room.closed || room.closeTimer == nil || time.Since(room.emptySince) < closeDelay {
		return false
	}
	room.closeTimer.Stop()
	room.closeTimer = nil
	room.closed = true
	return true
}

// closeIfEmpty closes the room unless a human reconnected
func (room *GameRoom) closeIfEmpty() {
	room.mu.Lock()
	room.closeTimer = nil
	if room.hasHumanClients() {
		room.mu.Unlock()
		log.Debug().Str("roomId", room.ID()).Msg("room had humans again")
		return
	}
	alreadyClosed := room.closed
	room.closed = true // from here on nobody can join
	room.mu.Unlock()

	if alreadyClosed {
		return
	}

	log.Debug().Str("roomId", room.ID()).Msg("nobody in room")
	room.shutdown()
	if room.manager != nil {
		room.manager.RemoveRoom(room.ID())
	}
}

// Close terminates the room and releases all clients
func (room *GameRoom) Close() {
	room.mu.Lock()
	alreadyClosed := room.closed
	room.closed = true
	if room.closeTimer != nil {
		room.closeTimer.Stop()
		room.closeTimer = nil
	}
	room.mu.Unlock()

	if !alreadyClosed {
		room.shutdown()
	}
}

// shutdown tells the clients that the room closed and stops its bots. Runs once per room.
func (room *GameRoom) shutdown() {
	log.Info().Str("roomId", room.ID()).Msg("room closing")

	// Notify all clients
	closeMessage := protocol.NewSuccessResponse("room_closed", map[string]any{
		"roomId": room.id,
	})

	room.Broadcast(closeMessage)

	// Explicitly close all bot clients to ensure proper cleanup
	for id, client := range room.Clients() {
		if client.IsBot() {
			log.Info().Str("roomId", room.ID()).Str("botId", id).Msg("closing bot client")
			client.Close()
		}
	}
}

// hasHumanClients requires room.mu to be held
func (room *GameRoom) hasHumanClients() bool {
	for _, c := range room.clients {
		if !c.IsBot() {
			return true
		}
	}
	return false
}

// Error definitions
var (
	ErrRoomClosed = errors.New("room is closed")
)
