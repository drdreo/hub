# Tell-It Game

A collaborative storytelling game where players take turns adding text to create stories together.

## Overview

Tell-It is a real-time multiplayer game where players:

1. Join a room together
2. Start the game when ready (minimum 2 players)
3. Take turns adding text to stories
4. Stories circulate between players, with each player adding to different stories
5. Vote to finish the game when stories are complete
6. View all completed stories at the end

## Game Flow

1. **Room Creation**: Create room with game type "tellit"
2. **Players Join**: 2-30 connected players can play in a room. Whoever joins a full room only watches
    > **Note:** While up to 30 players are supported, the recommended range for best gameplay is 2-8 players.
3. **Start Game**: Any player can start once min players reached
4. **Submit Text**: Players take turns adding to stories. Empty texts are refused
5. **Story Circulation**: Stories rotate between players
6. **Vote Finish**: All players vote when stories complete. Votes only count while a game runs. Players who are gone are not needed, and the votes are counted again when somebody leaves, returns or is kicked
7. **View Stories**: All completed stories displayed. They stay hidden until the game has ended
8. **Vote Restart** (optional): All players vote to play again

## Story Circulation Pattern

```
User A creates Story 1 → submits text → Story 1 goes to User B
User B receives Story 1 → submits text → Story 1 goes to User C
User C receives Story 1 → submits text → Story 1 goes to User A
User A receives Story 1 → continues...
```

### Configuration

Set the `TELLIT_DATABASE_URL` environment variable:

```bash
# SQLite (development)
TELLIT_DATABASE_URL=file:./db.sqlite

# PostgreSQL (production)
TELLIT_DATABASE_URL=postgres://user:password@host:port/dbname
```

If not set, defaults to SQLite in development mode.

The game connects only to store finished stories and waits up to a minute for a sleeping database. The room does not wait for it.

The Postgres test runs in CI and is skipped elsewhere, unless `TELLIT_TEST_POSTGRES_URL` names an empty database to test with.

### Schema

```sql
CREATE TABLE stories (
    id SERIAL PRIMARY KEY,
    text TEXT NOT NULL,
    author TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```
