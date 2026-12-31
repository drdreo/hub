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
3. **Choose a Place** (optional): Until the game starts, any player can choose where everybody sits. It stays for the next rounds
4. **Start Game**: Any player can start once at least 2 players are connected. A client can ask for more with `minUsers`, but not for fewer
5. **Submit Text**: Players take turns adding to stories. Empty texts are refused, and so is every text before the start or after the end
6. **Story Circulation**: Stories rotate between the players who are here, see below
7. **Vote Finish**: All players vote when stories complete. Votes only count while a game runs. Players who are gone are not needed, and the votes are counted again when somebody leaves, returns or is kicked
8. **View Stories**: All completed stories displayed. They stay hidden until the game has ended
9. **Vote Restart** (optional): All players vote to play again

## Story Circulation Pattern

```
User A creates Story 1 → submits text → Story 1 goes to User B
User B receives Story 1 → submits text → Story 1 goes to User C
User C receives Story 1 → submits text → Story 1 goes to User A
User A receives Story 1 → continues...
```

A story always goes to the first player who is here after the one who wrote its last line. This keeps the stories moving when somebody drops out:

- New stories skip players who are gone from the first moment on.
- Stories that already wait for a player who **lost the connection** stay for 30 seconds (`AwayTime`), because phones often lose it for a moment. After that they go on in the order in which they waited.
- Stories of a player who **leaves or is kicked** go on at once.
- Whoever comes back takes part again from the next story that reaches their seat. So does somebody who left and joins again over the same connection: they get their old seat.
- If only one player is here, stories wait at the seats of the others and nobody continues their own line. They go on as soon as somebody returns or joins. The one player can still finish the game and read.

The server can take up to a minute to notice a connection that broke without being closed. The 30 seconds start after that.

## Messages

After joining a room, a client has to ask for the current state with `request_update`. After a reconnect it comes by itself.

Every message is `{ "type": ..., "data": ... }`. When the server refuses something, it answers with `success: false` and an `error`.

### From the client

| Type                          | Data             |                                                                                                                      |
| ----------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------- |
| `join_room`                   | `options.look`   | Optional number from 0 to 31: which person the clients draw. Anything else counts as -1 and does not prevent joining |
| `set_place`                   | `{ place }`      | Only for players with a seat, before the game starts. Up to 20 of `a-z` and `0-9`. Empty means that nobody chose     |
| `start`                       |                  | Refused while fewer than 2 players are connected. Does nothing while a game runs or shows its stories                |
| `submit_text`                 | `{ text }`       | Refused unless a game runs, and if no story waits for the player                                                     |
| `vote_finish`, `vote_restart` |                  | Votes, or withdraws the vote. Finish only while a game runs, restart only after it ended                             |
| `vote_kick`                   | `{ kickUserID }` | Votes, or withdraws the vote                                                                                         |
| `request_stories`             |                  | Answered with `final_stories` once the game has ended                                                                |
| `request_update`              |                  | Answered with the current state                                                                                      |

### From the server

| Type                                        | Data                                          |                                                                                                                                                                                |
| ------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `users_update`                              | `{ users }`                                   | Each with `id`, `name`, `disconnected`, `afk`, `kickVotes`, `queuedStories`, `look` (-1 if unknown) and `hasStory` (passed on the first line of their own story in this round) |
| `place_update`                              | `{ place }`                                   | To everybody after `set_place`, and to a client that joins, reconnects or sends `request_update`                                                                               |
| `game_status`                               | `{ status }`                                  | `waiting`, `started` or `ended`                                                                                                                                                |
| `story_update`                              | `{ text, author, authorId, stats }` or `null` | The newest line of the story that waits for this player. Can also come when somebody goes or returns                                                                           |
| `final_stories`                             | `{ stories }`                                 | Each with `text` (all lines joined), `lines` (the same lines one by one), `author`, `authorId` and `stats`                                                                     |
| `finish_vote_update`, `restart_vote_update` | `{ votes }`                                   | IDs of the players who voted                                                                                                                                                   |
| `user_kicked`                               | `{ kickedUser }`                              | The name. The server closes the connection of that player a moment later                                                                                                       |

`author` is who began the story, also if they were kicked. `authorId` is the `id` of that player at the moment of the message. The server remembers in memory who wrote each line, but no message and no log line contains it, and it is not stored.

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
