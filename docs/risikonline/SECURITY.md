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
Explicit leave frees a lobby seat immediately. Whenever a seat is freed, check the roster
inside the same room event.

- If no seated or reserved players remain, close admission. Refuse every pending request
  with “Lobby closed” and apply the refusal cleanup above to each guest. Revoke their
  tokens and detach their sockets so Hub can close the empty room. Ignore late approvals.
- If the host's seat was freed and other seats remain, promote the earliest connected
  seated guest. If all remaining seats are reserved, the first to return becomes host.

Test with Ada as the only seated player and Ben awaiting approval. Cover explicit leave, reservation
expiry and a return just before expiry. Only the return keeps Ben's request open.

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

## Disconnecting and leaving

**Disconnect.** Use `DisconnectHandler` to reserve a dropped seat throughout play.
Pause when that player must act. Keep the decision open until they return. Never roll,
pass or move for them. If the required player is offline, offer **End without a winner**
to the remaining connected players. Require unanimous confirmation. Recheck absence and
the pending decision before ending. Clear confirmations when the decision or roster changes.

**Explicit leave during play (proposed resignation rule).** Warn that leaving forfeits
the match and require confirmation. In `OnClientLeave`, process a current player's
resignation once, in a single room event.

1. Revoke control permanently and remove the player from turn order. Remove their units,
   neutralize only territories they currently control and keep all placed HQ markers.
   Recalculate stars and income. An HQ held by a rival stays with that rival.
2. Cancel an unresolved battle involving the leaver without rolling or moving units.
   Keep any already committed results. Leave unrelated battles and decisions intact.
3. If one player remains, award them the win immediately, including in a duel. Otherwise,
   if the turn owner left, discard their unspent recruits and advance to the next surviving
   seat. If the defender left, return control to the attacker to expand or continue.
4. Publish one new revision and reject commands from the previous revision. Test an
   attacker leaving, a defender leaving, an uninvolved player leaving and a late defense.

## Room lifetime and replay

At start request five minutes through optional [KeepWhenEmpty](../../apps/gameserver/internal/room/room.go).
Hub normally closes empty rooms after 30 seconds and may reclaim extended rooms then
under load. On abandonment notify and detach remaining guests and restore normal cleanup.
A process restart ends the playtest. Show “Match expired” and offer a new room. Never
silently recreate the old room with `join_room`. Durable resume would require persisted
game state, pending decisions, seat recovery and exclusive ownership by one server.

For replay tests, record rules and map versions, shuffled seat order, accepted commands
including both dice choices, actual rolls, resignations and any abandonment. Use synthetic seat labels.
Replay through the pending defense and compare each revision, events and winner. Exercise
duplicate defense, simultaneous claims, late lobby callbacks and reconnect before and after
a roll over real WebSockets.
