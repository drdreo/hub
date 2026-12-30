# Game Server Integration Guide

## 📚 Documentation

**Start Here:** [Architecture Review Summary](../../ARCHITECTURE_REVIEW_SUMMARY.md) (Repository Root)

### Architecture Documentation

- **[Architecture Review](./documentation/ARCHITECTURE_REVIEW.md)** (21KB) - Comprehensive architectural analysis with detailed findings
- **[Action Items](./documentation/ARCHITECTURE_ACTION_ITEMS.md)** (8KB) - Prioritized list of improvements with effort estimates
- **[Design Patterns](./documentation/DESIGN_PATTERNS.md)** (15KB) - Best practices and design patterns with code examples
- **[Architecture Diagram](./documentation/ARCHITECTURE_DIAGRAM.md)** (13KB) - Visual diagrams, flow charts, and data structures

## Play and Test

`go test ./cmd/server -run TestPlaythrough -v` plays every game to its end. `go run ./cmd/play -h` plays on a running server. See [AGENTS.md](../../AGENTS.md#playing-the-games) for predictable dice, your own moves and playing along in the browser.

## Data Flow

- Store client ID and room ID for reconnect in session storage, not local storage to avoid shared data issues between
  browser tabs.

### Client Events

Client can send these events to the server (standard request messages). All messages use the envelope `{ type: string, data?: any }`.

- `join_room`
    - Purpose: Join an existing room or create one if `roomId` is omitted or not found.
    - Payload (`data`): `{ gameType: string, roomId?: string, playerName: string, options?: any, useToken?: boolean }`. With `useToken: true` the seat gets a secret token, see [Reconnection Flow](#reconnection-flow).
    - Success Response: `join_room_result` with data `{ clientId: string, roomId: string, token?: string }`
    - Error Response: `join_room_result` with `success: false` and `error` message
    - Special Case: If already in a room and you send `join_room`, the server returns a `reconnect_result` success instead (auto treat as reconnect) containing `{ clientId, roomId, token? }`.
- `leave_room`
    - Purpose: Leave the current room.
    - Payload: `{}` (no data needed)
    - Success Response: `leave_room_result` with `data: null`
    - Error Response: `leave_room_result` with `error` if not in a room
- `reconnect`
    - Purpose: Re-associate a new socket with a previous session.
    - Payload without a token: `{ clientId: string, roomId?: string }`. The session decides about the room, so a `roomId` must match it.
    - Payload with a token: `{ roomId: string, token: string, takeOver?: boolean }`. With `takeOver: true` it also takes the seat from a connection that the server still considers open, and closes that one.
    - Success Response: `reconnect_result` with data `{ clientId: string, roomId: string, gameType: string, token?: string }`
    - Error Response: `reconnect_result` with `error` (invalid session, room not found, seat in use, etc.)
- `game_action`
    - Purpose: Generic wrapper to send a game-specific action payload (the game sees `type = game_action`).
    - Payload: Game-defined JSON
    - Success/Error Response: `game_action_result`
    - Note: You do NOT have to use `game_action`; any other `type` sent while in a room is forwarded directly to the game's handler.
    - Direct Game Actions (Forwarded without wrapper)
        - Examples (TicTacToe): `make_move`, `restart_game`
        - Response: Game typically emits updated `game_state` or specific events; errors come back as `error` messages.
- `add_bot`
    - Purpose: Add a bot player to the current room (if supported by the game).
    - Payload: `{}`
    - Success Response: `add_bot_result` (data is `null`)
    - Error Response: `add_bot_result` with `error`
- `ping`
    - Purpose: Check if the connection is still alive. Browsers hide WebSocket pings from scripts, so an idle client can't see the server's own pings.
    - Payload: none
    - Success Response: `pong` with no data
- `get_room_list`
    - Purpose: Request current list of rooms for a given game type.
    - Payload: `{ gameType: string }`
    - Success Response: `room_list_update` (see below) immediately for requester
    - Error Response: `get_room_list_result` with `error`
- Other / Unknown Types
    - If the client is in a room, unknown types are passed to the game's `HandleMessage`; if not in a room, you get `error`.

### Server Events

Server sends these events to clients:

- `welcome`
    - Sent on initial WebSocket connection (before joining a room)
    - Data: `{ message: string }`
- `join_room_result`
    - Data (success): `{ clientId: string, roomId: string, token?: string }`
    - Data (error): `error` string
- `leave_room_result`
    - Data (success): `null`
    - Data (error): `error` string
- `reconnect_result`
    - Data (success): `{ clientId: string, roomId: string, gameType: string, token?: string }`
    - Data (error): `error` string
    - Note: When using `join_room` while already in a room, a success `reconnect_result` (without `gameType`) is returned to facilitate seamless UX.
- `client_joined`
    - Data: `{ clientId: string }` (broadcast to other clients when someone joins)
- `client_left`
    - Data: `{ clientId: string }` (broadcast when someone leaves)
- `room_closed`
    - Data: `{ roomId: string }` (broadcast when room is closed)
- `room_list_update`
    - Data: `Array<{ roomId: string, playerCount: number, started: boolean }>` (pushed on changes, at most once per second, and on `get_room_list` success)
- `add_bot_result`
    - Data (success): `null`
    - Data (error): `error` string
- `get_room_list_result`
    - Only sent on error for the `get_room_list` client action with `error` message (success uses `room_list_update`).
- `error`
    - Data: `{ success: false, error: string }` (generic validation & unknown message errors)

### Game-Specific Events (Optional / Per-Game)

Each game may define additional events; not all games emit the same ones. For example:

- TicTacToe:
    - `joined`: `{ clientId, symbol, roomId }` (sent only to the joining client)
    - `reconnected`: `{ clientId, symbol, roomId }` (sent only to the reconnecting client)
    - `game_state`: Full board & player state `{ board, players, currentTurn, winner, gameOver, drawGame }` (after each change)
- DiceGame:
    - `game_state`: `{ players, dice, selectedDice, setAside, started, currentTurn, winner, targetScore, ... }`
    - `busted`: `{ clientId, name }` (after a player busts a roll; may be delayed for animation)

### Response Format

All server responses share a common shape:

```
{ type: string, success: boolean, error?: string, data?: any }
```

Use `success` to drive optimistic UI updates; if `success` is false check `error`.

## Implementation Tips

### Client Side

1. **Connection Management**

    - Store connection data in session storage with a TTL
    - Implement automatic reconnection with exponential backoff
    - Handle connection errors gracefully with user feedback

2. **State Handling**

    - Keep local state in sync with server state
        - Especially after reconnecting
    - Events can be grouped into one message. Parse the message and handle all received events.

3. **Reconnection Logic**
    - Always check game state after reconnection due to possible race conditions
    - If reconnected and game_state events arrive out of order, use the most recent

### Server Side

1. **Game Implementation**

    - Ensure all state changes are atomic
    - Use proper locking for concurrent access to shared resources
    - Register game handlers through the game registry

## Example: Minimal Client Setup

```javascript
class GameClient {
    constructor(serverUrl) {
        this.serverUrl = serverUrl;
        this.socket = null;
        this.clientId = sessionStorage.getItem("clientId");
        this.roomId = sessionStorage.getItem("roomId");
        this.eventHandlers = {};
    }

    connect() {
        this.socket = new WebSocket(this.serverUrl);

        this.socket.onopen = () => this.onConnectionOpen();
        this.socket.onclose = () => this.onConnectionClosed();
        this.socket.onerror = error => this.onConnectionError(error);
        this.socket.onmessage = event => this.onMessage(event);
    }

    onConnectionOpen() {
        console.log("Connected to game server");

        // Try to reconnect if we have previous session
        if (this.clientId && this.roomId) {
            this.reconnect(this.roomId, this.clientId);
        }

        this.trigger("connected");
    }

    // Additional methods...

    // Event handling system
    on(event, callback) {
        if (!this.eventHandlers[event]) {
            this.eventHandlers[event] = [];
        }
        this.eventHandlers[event].push(callback);
    }

    trigger(event, data) {
        const handlers = this.eventHandlers[event] || [];
        handlers.forEach(handler => handler(data));
    }
}
```

## Common Issues & Solutions

1. **Stale UI**
    - Problem: UI doesn't reflect current game state after reconnect
    - Solution: Force UI refresh on reconnection completion

# Game Server Architecture

This document outlines the architecture of the WebSocket-based game server implemented in Go, designed to support
multiple room-based multiplayer browser games.

## Overview

The game server provides a centralized infrastructure for managing WebSocket connections, rooms, and game sessions. It
uses a plugin-based architecture that allows different games to register their logic with the server while sharing
common infrastructure.

## Core Components

### Connection Management

- WebSocket connection handling using Gorilla WebSocket
- Client session tracking and lifecycle management

### Room System

- Room creation and management
- Room joining/leaving/reconnecting logic
- Targeted message broadcasting (to specific clients or rooms)
- Room state persistence

### Room Isolation

All games share one process, so a room must not be able to affect another one:

- **One event at a time.** `Room.Run` executes every join, message, reconnect and timer of a room one after the other. Game code can change its state without locks. A slow or stuck event only holds up its own room.
- **Contained panics.** If an event panics, it is logged, sent to Sentry and dropped. The room and all other rooms keep running.
- **Rules for game code.** Use `room.After` instead of `time.AfterFunc`, never touch the state from another goroutine without `room.Run`, and never call `room.Run` from inside a handler.
- **Limits.** Room names have up to 64 characters and 500 rooms can be open at once. A client that lets more than 256 messages or 512 KB wait is disconnected and can reconnect. A client can send 100 messages at once and 20 per second after that. Further messages are handled later.
- **No shared start-up dependencies.** A game that can not start is logged and left out, and the other games run. Connect to a database when it is needed, not at start, because it may be asleep.

A panic can be recovered, but concurrent map access, a stack overflow or running out of memory still end the process.

### Message Routing

- Protocol-based message routing
- Game-specific message handling
- Efficient message distribution

### Game Registry

- Centralized registry for game implementations
- Game-specific configuration and initialization

## Architecture Diagram

```
┌────────────────────────────────────────────────────────────────┐
│                      Game Server (Go)                          │
│                                                                │
│  ┌─────────────┐   ┌─────────────┐   ┌─────────────────────┐   │
│  │  Client     │   │    Room     │   │   Game Registry     │   │
│  │  Manager    │◄──┤   Manager   │◄──┤                     │   │
│  └─────┬───────┘   └─────┬───────┘   │  ┌───────────────┐  │   │
│        │                 │           │  │ Chess Game    │  │   │
│  ┌─────▼───────┐   ┌─────▼───────┐   │  └───────────────┘  │   │
│  │   Client    │   │    Room     │   │  ┌───────────────┐  │   │
│  │   Sessions  │◄──┤   Sessions  │◄──┤  │ Poker Game    │  │   │
│  └─────────────┘   └─────────────┘   │  └───────────────┘  │   │
│                                      │  ┌───────────────┐  │   │
│                                      │  │ Trivia Game   │  │   │
│                                      │  └───────────────┘  │   │
│                                      └─────────────────────┘   │
│                                                                │
└────────────────────────────────────────────────────────────────┘
             │                  │                  │
             │                  │                  │
             ▼                  ▼                  ▼
   ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐
   │  Browser Client │ │  Browser Client │ │  Browser Client │
   └─────────────────┘ └─────────────────┘ └─────────────────┘
```

## Key Interfaces

```go
package docs

import "encoding/json"

// interfaces/interfaces.go

type Client interface {
	ID() string
	Send(message []byte) error
	Room() Room
	SetRoom(room Room)
	Close()
}

type Room interface {
	ID() string
	GameType() string
	Join(client Client) error
	Leave(client Client)
	Broadcast(message []byte, exclude ...Client)
	BroadcastTo(message []byte, clients ...Client)
	Clients() map[string]Client
	State() interface{}
	SetState(state interface{})
	Close()
	IsClosed() bool
}

type Game interface {
	Type() string
	HandleMessage(client Client, room Room, msgType string, payload []byte)
	InitializeRoom(room Room, options json.RawMessage) error
	OnClientJoin(client Client, room Room)
	OnClientLeave(client Client, room Room)
}

type RoomManager interface {
	CreateRoom(options interface{}) (Room, error)
	GetRoom(roomID string) (Room, error)
	RemoveRoom(roomID string)
	ListRooms() []Room
	GetAllRoomsByGameType(gameType string) []Room
}

type ClientManager interface {
	RegisterClient(client Client, gameType string)
	UnregisterClient(client Client)
	GetClientsByGameType(gameType string) []Client
}

```

## Message Flow

1. Client connects to server via WebSocket (should provide game type)
2. Client joins or creates a room with specific game type
3. Server initializes room with game-specific logic
4. Client sends game actions as messages
5. Server routes messages to appropriate game handler
6. Game logic processes messages and updates room state
7. Server broadcasts state changes to clients in room

## Reconnection Flow

1. Client disconnects (browser refresh)

    - client.Close() stores session data in global session store, unless the seat has a token
    - Session includes client ID, room ID, game type, and metadata
    - The game is told if it implements `interfaces.DisconnectHandler`

2. Client reconnects (on browser load)

    - Client sends "reconnect" message with old client ID from sessionStorage
    - Server fetches session data from global store
    - Server rejoins client to the room
    - Game handles reconnection logic via OnClientReconnect
    - Session is removed from the store

3. Cleanup routine automatically removes sessions after timeout

### With a Token

New clients should join with `useToken: true` and store the `token` next to the client ID and the room ID.

- The token stays the same for as long as the room exists, although each reconnect changes the client ID. It ends with `leave_room`.
- A seat with a token always needs it to reconnect.
- It is a secret between the server and its owner. Never log it or send it to anybody else.
- A connection that was replaced with `takeOver` ends with close code `4001`. Its client must not reconnect by itself, or two tabs would take the seat from each other.
- Only send `takeOver: true` with a token of the same tab. A new tab that finds the token in a shared storage should leave an open connection alone.

## Absent Players

A player who loses the connection or leaves does not stop the game for the others.

| Game      | Situation                     | What happens                                                                                                                                                               |
| --------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Owe Drahn | Connection lost, waiting room | Seat is removed after 20 seconds. If everybody else is ready, the game starts, also when somebody leaves on purpose.                                                       |
| Owe Drahn | Connection lost, running game | Seat, life and bets stay. The server makes the move 6 seconds after the turn began or the connection was lost, whichever is later. Coming back before gives the turn back. |
| Owe Drahn | Left, running game            | The server makes each move after 2.5 seconds, the time the clients need to show the last one. Bets settle as usual. The seat is removed after the game.                    |
| Dice game | Connection lost               | The turn ends without the unsaved points once the player is gone for 6 seconds. Further turns are skipped until the player is back.                                        |
| Dice game | Left                          | The turn ends at once without the unsaved points. Further turns are skipped.                                                                                               |

- For an absent player of Owe Drahn, the server rolls below 12 (below 13 with one or two lives left, and always with the last one). From there on it gives up a life and chooses the player with the most lives.
- Somebody who left and joins the room again on the same connection gets the seat back, as long as it is not removed.
- A dice game that has not started frees the seat of somebody who leaves.
- While nobody is in the room, the game waits. The room closes after 30 seconds.
- The time starts when the server notices the lost connection. That takes up to a minute if the device is gone without closing it.
- Owe Drahn 2 has its own rules, see `games/owe_drahn_2`. The other games are not told about lost connections.
