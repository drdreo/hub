# Agent Guidelines for Hub Repository

This is my hub NX monorepo containing common tooling for my applications.
From web games, web servers to CLIs. Prefered languages: Go, TypeScript, Angular / React

## Build/Test Commands

- **Build all**: `nx affected -t build`
- **Test all**: `nx affected -t test`
- **Lint all**: `nx affected -t lint`
- **Format check**: `nx format:check`
- **Format write**: `nx format:write`
- **Single project test**: `nx test <project-name>` (e.g., `nx test owe-drahn`)
- **Single Go test**: `cd apps/gameserver && go test ./path/to/package -run TestName`
- **Go test file**: `cd apps/gameserver && go test ./path/to/package -v`

## Playing the Games

Play the affected game to its end after changing the game server or a game client. None of this needs keys or accounts.

- **Every game, automatically**: `cd apps/gameserver && go test ./cmd/server -run TestPlaythrough -v` prints every message.
- **Local server**: `STAGE=development PORT=6970 go run ./cmd/server` in `apps/gameserver`. Port 6969 is the default and may be used by another agent, so pick a free one.
- **One game on that server**: `go run ./cmd/play -url ws://localhost:6970/ws -game owedrahn -players 3`. It exits with 1 if the game breaks. `-h` lists the options, such as `-reconnect-after`.
- **Your own moves**: add `-manual` and send one move per line, also forbidden ones: `printf 'p1 ready true\np2 ready true\nturn roll\n' | go run ./cmd/play -url ws://localhost:6970/ws -game owedrahn -manual`. The commands are described in `internal/playtest/manual.go`.
- **Predictable dice**: start the server with `DICE=5,5,6` to decide the first rolls. After that they are random.
- **In the browser**: start the client with `VITE_GAMESERVER_URL=http://localhost:6970 nx serve owe-drahn --port 4270`, join a room there, and seat an opponent with `go run ./cmd/play -url ws://localhost:6970/ws -game owedrahn -room <room> -players 1 -reaction-time 2s -timeout 30m`. Owe Drahn is the only game with a client in this repository.
- **New game**: add a strategy in `internal/playtest/strategies.go` and a case in `TestPlaythrough`.

## Code Style

- **TypeScript**: Strict mode enabled, no implicit any, decorators enabled for NestJS
- **Imports**: Use path aliases from tsconfig, absolute imports preferred over relative beyond parent directory
- **Formatting**: Prettier with 104 print width, 4 spaces, no trailing commas, arrow parens avoided
- **Naming**: camelCase for TS/JS, PascalCase for React components/Go types, snake_case for Go files
- **Error handling**: Use class-validator for DTOs, proper error responses with success/error flags
- **Testing**: Vitest for TS, Go native testing, descriptive test names, mock external dependencies
- **React**: Functional components with hooks, SCSS modules for styling, Redux Toolkit for state
- **Go**: Interfaces in internal/interfaces, table-driven tests, proper error wrapping
- **Monorepo**: Nx workspace, apps/ for deployables, packages/ for shared libs, enforce module boundaries
