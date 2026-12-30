package room

import (
	"context"
	"errors"
	"fmt"
	"gameserver/internal/interfaces"
	"gameserver/internal/safe"
	"maps"
	"slices"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/rs/zerolog/log"
)

const (
	// maxNameLength is the longest room name in characters. A generated ID has 36.
	maxNameLength = 64

	// maxRooms is the number of rooms that can be open at once, over all games
	maxRooms = 500
)

// RoomManager handles the creation and tracking of game rooms
type RoomManager struct {
	rooms            map[string]interfaces.Room
	mu               sync.RWMutex
	gameRegistry     interfaces.GameRegistry
	cleanupInterval  time.Duration
	cleanupTicker    *time.Ticker
	cleanupStop      chan struct{}
	onRoomListChange func(gameType string)
}

// RoomManagerOption is a functional option for configuring RoomManager
type RoomManagerOption func(*RoomManager)

// WithCleanupInterval sets a custom cleanup interval
func WithCleanupInterval(interval time.Duration) RoomManagerOption {
	return func(rm *RoomManager) {
		rm.cleanupInterval = interval
	}
}

// WithRoomListChangeCallback sets a callback to be called when room lists change
func WithRoomListChangeCallback(callback func(gameType string)) RoomManagerOption {
	return func(rm *RoomManager) {
		rm.onRoomListChange = callback
	}
}

func (rm *RoomManager) SetRoomListChangeCallback(callback func(gameType string)) {
	rm.onRoomListChange = callback
}

// NewRoomManager creates a new room manager
func NewRoomManager(registry interfaces.GameRegistry, opts ...RoomManagerOption) *RoomManager {
	rm := &RoomManager{
		rooms:           make(map[string]interfaces.Room),
		gameRegistry:    registry,
		cleanupInterval: 5 * time.Minute, // Default: 5 minutes
		cleanupStop:     make(chan struct{}),
	}

	// Apply options
	for _, opt := range opts {
		opt(rm)
	}

	rm.startCleanup()

	return rm
}

// startCleanup starts the background cleanup routine
func (m *RoomManager) startCleanup() {
	m.cleanupTicker = time.NewTicker(m.cleanupInterval)
	go func() {
		for {
			select {
			case <-m.cleanupTicker.C:
				safe.Do("room cleanup", func() error {
					m.Cleanup()
					return nil
				})
			case <-m.cleanupStop:
				m.cleanupTicker.Stop()
				return
			}
		}
	}()
}

// Stop gracefully stops the room manager and its cleanup routine
func (m *RoomManager) Stop() {
	close(m.cleanupStop)

	// Close all remaining rooms
	m.mu.Lock()
	rooms := m.rooms
	m.rooms = make(map[string]interfaces.Room)
	m.mu.Unlock()

	for _, room := range rooms {
		room.Close()
	}

	log.Info().Msg("room manager stopped")
}

// CreateRoom creates a new game room
func (m *RoomManager) CreateRoom(ctx context.Context, createOptions interfaces.CreateRoomOptions) (interfaces.Room, error) {
	// Verify game type exists
	if !m.gameRegistry.HasGame(createOptions.GameType) {
		return nil, errors.New("unknown game type")
	}

	if createOptions.RoomID != nil && utf8.RuneCountInString(*createOptions.RoomID) > maxNameLength {
		return nil, ErrRoomNameTooLong
	}

	room := NewRoom(m, createOptions.GameType, createOptions.RoomID)
	log.Info().Str("id", room.ID()).Str("type", room.GameType()).Msg("room created")

	// Initialize with game-specific settings
	if err := m.gameRegistry.InitializeRoom(ctx, room, createOptions.Options); err != nil {
		return nil, err
	}

	// Store room. If two players opened the same link at once, the second one gets the first one's room.
	m.mu.Lock()
	if existing, exists := m.rooms[room.ID()]; exists && !existing.IsClosed() {
		m.mu.Unlock()
		return existing, nil
	}
	var gone *GameRoom
	if len(m.rooms) >= maxRooms {
		if gone = m.makeWay(); gone == nil {
			m.mu.Unlock()
			return nil, ErrTooManyRooms
		}
	}
	m.rooms[room.ID()] = room
	m.mu.Unlock()

	if gone != nil {
		log.Info().Str("roomId", gone.ID()).Str("type", gone.GameType()).Str("newRoomId", room.ID()).
			Msg("server is full, a waiting room made way")
		gone.shutdown()
		if m.onRoomListChange != nil && gone.GameType() != room.GameType() {
			m.onRoomListChange(gone.GameType())
		}
	}

	log.Debug().Msg("room stored")

	// Notify about room list change
	if m.onRoomListChange != nil {
		m.onRoomListChange(createOptions.GameType)
	}

	return room, nil
}

// makeWay removes a room that waits longer than usual for its players, if there is one. m.mu must be held.
func (m *RoomManager) makeWay() *GameRoom {
	for id, r := range m.rooms {
		if room, ok := r.(*GameRoom); ok && room.makeWay() {
			delete(m.rooms, id)
			return room
		}
	}
	return nil
}

// GetRoom retrieves a room by ID
func (m *RoomManager) GetRoom(roomID string) (interfaces.Room, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	room, exists := m.rooms[roomID]
	if !exists {
		return nil, ErrRoomNotFound
	}

	return room, nil
}

// GetAllRoomsByGameType retrieves a room by ID
func (m *RoomManager) GetAllRoomsByGameType(gameType string) []interfaces.Room {
	m.mu.RLock()
	defer m.mu.RUnlock()

	var roomList []interfaces.Room
	for _, room := range m.rooms {
		if room.GameType() == gameType {
			roomList = append(roomList, room)
		}
	}
	return roomList
}

// RemoveRoom removes a room
func (m *RoomManager) RemoveRoom(roomID string) {
	m.mu.Lock()

	log.Info().Str("roomId", roomID).Msg("removing room")

	room, exists := m.rooms[roomID]
	delete(m.rooms, roomID)
	m.mu.Unlock()

	if !exists {
		return
	}
	room.Close()

	// Notify about room list change after releasing the lock
	if m.onRoomListChange != nil {
		m.onRoomListChange(room.GameType())
	}
}

// ListRooms returns a list of all active rooms
func (m *RoomManager) ListRooms() []interfaces.Room {
	m.mu.RLock()
	defer m.mu.RUnlock()

	return slices.Collect(maps.Values(m.rooms))
}

// Cleanup periodically checks for and removes empty rooms
// Returns a slice of game types that had rooms cleaned up
func (m *RoomManager) Cleanup() []string {
	// First find empty rooms with read lock
	m.mu.RLock()
	type roomInfo struct {
		id       string
		gameType string
	}
	roomsToCleanup := make([]roomInfo, 0)
	for id, room := range m.rooms {
		if isAbandoned(room) {
			roomsToCleanup = append(roomsToCleanup, roomInfo{id: id, gameType: room.GameType()})
		}
	}
	m.mu.RUnlock()

	// Early return if nothing to cleanup
	if len(roomsToCleanup) == 0 {
		log.Debug().Msg("cleanup completed: no empty rooms found")
		return nil
	}

	log.Info().
		Int("count", len(roomsToCleanup)).
		Msg("cleaning up empty rooms")

	// Then remove rooms incrementally with brief write locks
	// Track which game types were affected
	affectedGameTypes := make(map[string]bool)
	cleanedCount := 0
	for _, info := range roomsToCleanup {
		m.mu.Lock()

		// Double-check room is still empty (could have changed between locks)
		if room, exists := m.rooms[info.id]; exists {
			if isAbandoned(room) {
				room.Close()
				delete(m.rooms, info.id)
				affectedGameTypes[info.gameType] = true
				cleanedCount++
			}
		}

		m.mu.Unlock()
	}

	log.Info().
		Int("cleaned", cleanedCount).
		Int("checked", len(roomsToCleanup)).
		Msg("cleanup completed")

	// Convert affected game types map to slice and notify about changes
	gameTypes := make([]string, 0, len(affectedGameTypes))
	for gameType := range affectedGameTypes {
		gameTypes = append(gameTypes, gameType)

		// Notify about room list change for this game type
		if m.onRoomListChange != nil {
			m.onRoomListChange(gameType)
		}
	}

	return gameTypes
}

// isAbandoned reports if a room is empty and nothing else is going to close it.
// Rooms with a running close timer still wait for their players to reconnect.
func isAbandoned(room interfaces.Room) bool {
	if timed, ok := room.(interface{ ClosesSoon() bool }); ok && timed.ClosesSoon() {
		return false
	}
	return len(room.Clients()) == 0
}

var (
	ErrRoomNotFound    = errors.New("room not found")
	ErrRoomNameTooLong = fmt.Errorf("room name is too long, the limit is %d characters", maxNameLength)
	ErrTooManyRooms    = errors.New("too many open rooms, try again later")
)
