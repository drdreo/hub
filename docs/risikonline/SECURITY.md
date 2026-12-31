# RisikOnline multiplayer and recovery

For a private playtest with 2–5 guests, keep the match in memory on one Hub server.
Implement these proposed policies in the RisikOnline game package. Leave the existing
[Hub interfaces](../../apps/gameserver/internal/interfaces/interfaces.go), router, registry,
sessions and room manager unchanged.

Use the old repository for behavior only. Keep legacy configuration, credentials, admin
tools, accounts and production data out of Hub. Use synthetic players and fresh local rooms.
Review access controls and network exposure separately before any public deployment.

## Getting a seat

Create with `join_room`, a display name and `useToken: true`, omitting `roomId`. The creator
hosts. Share the generated room ID. Hub lists IDs publicly and may create a room for a
missing ID. Treat the ID as an address. Refuse guests who find a fresh room without a host.

Show the host each guest's name and a request number to compare with their friend. Send
waiting guests only their own request status from the game. Send game views directly to
admitted seats. Serialize approvals. Recheck the current host, request ID, guest connection,
lobby phase and capacity on each approval. The first valid approval wins the last seat.

Hub [joins the socket before calling the game](../../apps/gameserver/internal/game/registry.go).
Wait for both the router result and a RisikOnline seat grant, in either order. For a full,
started, declined or tokenless request, send a specific refusal, erase the request, remove
its token, then call `room.Leave(client)` and `client.SetRoom(nil)` inside the room event.
A later successful `join_room_result` cannot override refusal. Drop disconnected requests.

Only the host can admit, decline or start. Reserve disconnected lobby seats for 30 seconds,
then revoke the token and free the seat. A `room.After` callback must still match that
specific absence. Ignore it after a return, another disconnect or the start of play.
Explicit leave frees a lobby seat immediately. When the host leaves or their reservation
expires, promote the earliest seated guest still connected or the first to return.
Reset readiness on roster changes. Start with 2–5 seats, all connected and ready.
Dismiss pending requests, lock seats, retire host privileges and shuffle on the server.

## Recovering a guest session

Keep the room ID and token in tab-scoped session storage. Warn guests that closing the tab
can lose the seat. On wake, disable moves and send Hub's `ping`. On `pong`, request a fresh
snapshot. On disconnect or a missing reply, retry `reconnect` with room ID and token using
backoff. On “seat in use,” ask before sending `takeOver: true`. The replaced tab stops
retrying on close code `4001`.

In `OnClientReconnect`, map the old client ID to a stable seat. Return an error for expired
or unseated claims so Hub rolls back the join. Rebind once and ignore the old socket's
messages, leave and disconnect events. Invalidate the current binding inside `OnClientLeave`
before Hub removes the token. Read every response in each batch. Replace local state with
the latest personalized snapshot and clear queued gestures. Clear the token on leave or expiry.
Keep tokens out of links, game views, logs, analytics and replays. Omit guest names and
message bodies from telemetry.

## Recovering a battle

Use Hub's serialized room events. Check the current socket, match ID, `expectedRevision`,
acting seat, phase, ownership, path, garrison and legal counts before changing state.
Reject stale or duplicate commands without consuming dice. Send the seated player a fresh view.

1. Ada commits three attack dice. Record the source, target, dice count and both seats in
   a pending battle. Show Ada “Waiting for Ben.” Only Ben can choose the defense.
2. Ben refreshes. Restore the exact pending battle, including the legal defense choices.
   Even with a single unit, Ben must confirm his one die. With two or more he chooses one
   or two dice.
3. On a valid defense, roll both sides on the server and commit losses and results together.
   A lost reply followed by reconnect must show the committed result. If the battle continues,
   Ada can attack again or break off. Clearing an HQ leaves it empty. Occupation requires
   a separate move if the match is still running.

## Interruptions and replay

Use `DisconnectHandler` to reserve a dropped seat throughout play. Pause when that player
must act. Keep the decision open until they return. Never roll, pass or move for them.
Warn before explicit leave since it permanently gives up the seat. If the required player
is absent, offer **End without a winner** to the remaining connected players. Require their
unanimous confirmation. Recheck absence and the pending decision before ending. Clear
confirmations when the decision or connected players change.

At start request five minutes through optional [KeepWhenEmpty](../../apps/gameserver/internal/room/room.go).
Hub normally closes empty rooms after 30 seconds and may reclaim extended rooms then
under load. On abandonment notify and detach remaining guests and restore normal cleanup.
A process restart ends the playtest. Show “Match expired” and offer a new room. Never
silently recreate the old room with `join_room`. Durable resume would require persisted
game state, pending decisions, seat recovery and exclusive ownership by one server.

For replay tests, record rules and map versions, shuffled seat order, accepted commands
including both dice choices, actual rolls and any abandonment. Use synthetic seat labels.
Replay through the pending defense and compare each revision, events and winner. Exercise
duplicate defense, simultaneous claims, late lobby callbacks and reconnect before and after
a roll over real WebSockets.
