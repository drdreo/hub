package interfaces

import (
	"context"
	"encoding/json"
	"gameserver/internal/protocol"
	"time"
)

// Environment represents the application environment, development or production
type Environment string

const (
	Production  Environment = "production"
	Development Environment = "development"
)

// Client represents a connected websocket client
type Client interface {
	ID() string
	Send(message *protocol.Response) error
	Room() Room
	SetRoom(room Room)
	Close()
	IsBot() bool
}

type Room interface {
	ID() string
	GameType() string
	IsClosed() bool
	// Run executes fn as the room's only running game event and contains its panics.
	// All access to the game state belongs in here. Do not nest calls: fn must not call Run on the same room.
	Run(fn func() error) error
	// After schedules fn as a game event of this room. It is skipped if the room closed in the meantime.
	After(delay time.Duration, fn func())
	Join(client Client) error
	Leave(client Client)
	SendTo(message *protocol.Response, clientId string)
	Broadcast(message *protocol.Response, exclude ...Client)
	BroadcastTo(message *protocol.Response, clients ...Client)
	Clients() map[string]Client
	State() any
	SetState(state any)
	Close()
}

type CreateRoomOptions struct {
	GameType   string          `json:"gameType"`
	PlayerName string          `json:"playerName"`
	RoomID     *string         `json:"roomId,omitempty"`
	Options    json.RawMessage `json:"options,omitempty"`
}

type ClientManager interface {
	RegisterClient(client Client, gameType string)
	UnregisterClient(client Client)
	GetClientsByGameType(gameType string) []Client
}

type RoomManager interface {
	CreateRoom(ctx context.Context, createOptions CreateRoomOptions) (Room, error)
	GetRoom(roomID string) (Room, error)
	RemoveRoom(roomID string)
	GetAllRoomsByGameType(gameType string) []Room
}

// Game defines the interface for game implementations
type Game interface {
	Type() string
	HandleMessage(client Client, room Room, msgType string, data []byte) error
	InitializeRoom(ctx context.Context, room Room, options json.RawMessage) error
	OnClientJoin(client Client, room Room, options CreateRoomOptions)
	OnClientLeave(client Client, room Room)
	OnClientReconnect(client Client, room Room, oldClientId string) error
	OnBotAdd(client Client, room Room, registry GameRegistry) (Client, string, error)
}

type GameRegistry interface {
	RegisterGame(game Game)
	GetGame(gameType string) (Game, error)
	HasGame(gameType string) bool
	InitializeRoom(ctx context.Context, room Room, options json.RawMessage) error
	HandleMessage(client Client, msgType string, data []byte) error
	HandleClientJoin(client Client, room Room, options CreateRoomOptions) error
	HandleClientLeave(client Client, room Room) error
	HandleClientReconnect(client Client, room Room, oldClientId string) error
	HandleAddBot(client Client, room Room) error
}

type M map[string]any
