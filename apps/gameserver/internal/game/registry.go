package game

import (
	"context"
	"encoding/json"
	"errors"
	"gameserver/internal/interfaces"
	"gameserver/internal/safe"
	"github.com/rs/zerolog/log"
	"maps"
	"slices"
	"sync"
)

// Registry manages game registrations
type Registry struct {
	games map[string]interfaces.Game
	mu    sync.RWMutex
}

// NewRegistry creates a new game registry
func NewRegistry() *Registry {
	log.Debug().Msg("game registry created")
	return &Registry{
		games: make(map[string]interfaces.Game),
	}
}

// RegisterGame adds a game to the registry
func (r *Registry) RegisterGame(game interfaces.Game) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.games[game.Type()] = game
	log.Debug().Str("type", game.Type()).Msg("game registered")
}

// GetGame retrieves a game by type
func (r *Registry) GetGame(gameType string) (interfaces.Game, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	game, exists := r.games[gameType]
	if !exists {
		return nil, ErrGameTypeNotFound
	}

	return game, nil
}

// HasGame checks if a game type is registered
func (r *Registry) HasGame(gameType string) bool {
	r.mu.RLock()
	defer r.mu.RUnlock()

	_, exists := r.games[gameType]
	return exists
}

// HandleMessage routes a message to the appropriate game handler
func (r *Registry) HandleMessage(client interfaces.Client, msgType string, data []byte) error {
	room := client.Room()
	if room == nil {
		return ErrClientNotInRoom
	}

	if room.IsClosed() {
		return ErrRoomIsClosed
	}

	gameType := room.GameType()
	game, err := r.GetGame(gameType)
	if err != nil {
		return err
	}

	return room.Run(func() error {
		return game.HandleMessage(client, room, msgType, data)
	})
}

// InitializeRoom initializes a room with game-specific state
func (r *Registry) InitializeRoom(ctx context.Context, room interfaces.Room, options json.RawMessage) error {
	gameType := room.GameType()
	game, err := r.GetGame(gameType)
	if err != nil {
		return err
	}

	return room.Run(func() error {
		return game.InitializeRoom(ctx, room, options)
	})
}

// HandleClientJoin notifies the game when a client joins
func (r *Registry) HandleClientJoin(client interfaces.Client, room interfaces.Room, options interfaces.CreateRoomOptions) error {
	gameType := room.GameType()
	game, err := r.GetGame(gameType)
	if err != nil {
		return err
	}

	return room.Run(func() error {
		// Join the room
		if err := room.Join(client); err != nil {
			log.Error().Err(err).Str("id", room.ID()).Msg("failed to join room")
			return err
		}

		game.OnClientJoin(client, room, options)
		return nil
	})
}

func (r *Registry) HandleAddBot(client interfaces.Client, room interfaces.Room) error {
	gameType := room.GameType()
	game, err := r.GetGame(gameType)
	if err != nil {
		return err
	}

	var botClient interfaces.Client
	var botName string
	err = room.Run(func() (err error) {
		botClient, botName, err = game.OnBotAdd(client, room, r)
		return err
	})
	if err != nil {
		return err
	}

	return r.HandleClientJoin(botClient, room, interfaces.CreateRoomOptions{
		PlayerName: botName,
	})
}

// HandleClientLeave notifies the game when a client leaves
func (r *Registry) HandleClientLeave(client interfaces.Client, room interfaces.Room) error {
	gameType := room.GameType()
	game, err := r.GetGame(gameType)
	if err != nil {
		return err
	}

	return room.Run(func() error {
		game.OnClientLeave(client, room)
		return nil
	})
}

// HandleClientDisconnect tells games that care about it that a client lost its connection
func (r *Registry) HandleClientDisconnect(client interfaces.Client, room interfaces.Room) error {
	game, err := r.GetGame(room.GameType())
	if err != nil {
		return err
	}
	handler, ok := game.(interfaces.DisconnectHandler)
	if !ok {
		return nil
	}

	return room.Run(func() error {
		if !room.IsClosed() {
			handler.OnClientDisconnect(client, room)
		}
		return nil
	})
}

// HandleClientReconnect joins the client into the room and lets the game give it back its seat.
// Both are one event of the room. A client that the game refuses leaves again before the next event.
func (r *Registry) HandleClientReconnect(client interfaces.Client, room interfaces.Room, claim interfaces.SeatClaim) error {
	gameType := room.GameType()
	game, err := r.GetGame(gameType)
	if err != nil {
		return err
	}

	return room.Run(func() error {
		oldClientId := claim.ClientID
		var open interfaces.Client // the connection that has the seat, if the server did not notice its end
		if claim.Token != "" {
			// An earlier reconnect may have changed the ID without the client knowing
			oldClientId = room.TokenOwner(claim.Token)
			open = room.Clients()[oldClientId]
		}
		if oldClientId == "" || claim.Token == "" && room.Token(oldClientId) != "" {
			return ErrSeatNotFound
		}
		if open != nil && !claim.TakeOver {
			return ErrSeatInUse
		}

		if err := room.Join(client); err != nil {
			return err
		}

		seated := false
		defer func() { // also runs if the game panics
			if !seated {
				room.Leave(client)
				client.SetRoom(nil)
			}
		}()
		if err := game.OnClientReconnect(client, room, oldClientId); err != nil {
			return err
		}
		seated = true

		if claim.Token != "" {
			room.SetToken(claim.Token, client.ID())
		}
		if open != nil {
			room.Leave(open)
			safe.Go("replaced connection", func() { closeReplaced(open) }) // a dead connection can block
		}
		return nil
	})
}

func closeReplaced(client interfaces.Client) {
	if replaced, ok := client.(interface{ CloseReplaced() }); ok {
		replaced.CloseReplaced()
		return
	}
	client.Close()
}

// ListGames returns a list of all registered game types
func (r *Registry) ListGames() []string {
	r.mu.RLock()
	defer r.mu.RUnlock()

	return slices.Collect(maps.Keys(r.games))
}

var (
	ErrClientNotInRoom  = errors.New("client not in room")
	ErrGameTypeNotFound = errors.New("game type not found")
	ErrRoomIsClosed     = errors.New("room is closed")
	ErrSeatNotFound     = errors.New("session expired or not found")
	ErrSeatInUse        = errors.New("seat is in use on another connection")
)
