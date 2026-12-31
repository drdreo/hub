# RisikOnline implementation handoff

**Proposal only.** Start implementation after the owner approves the design and requests
a build. Aim for one private match among 2–5 friends. Prove the base loop first, then restore supply drops and items. Defer accounts, bot
training, production registration and deployment.

## 1. Agree on the game before splitting the build

Run three short investigations in parallel and bring the results to one review.

- **Board** — Preserve the [original world map](https://github.com/drdreo/risikonline/blob/45a39eb/data/map.ts). Match all 42 IDs and 82 two-way connections, including sea routes. Test legal starts at each player count. Verify the six region
  bonuses for Asia (+7), Europe (+5), North America (+5), Africa (+3), Australia (+2) and
  South America (+2). Use the [original SVG](https://github.com/drdreo/risikonline/blob/45a39eb/client/src/app/game/map/map.component.html) as reference. Reuse it if available for that purpose or redraw the same world with identical routes.
- **Interaction** — Sketch the lobby, attack, pending defense, empty HQ and outcome on a
  phone. Ask both players to identify who acts next and explain when a star changes hands.
- **Test design** — Predict both outcomes of the four-seat example below and the result of
  a duel. Trace joining, refreshing and leaving against the [multiplayer proposal](SECURITY.md).

Start from these rules. Shuffle ready players. Each places an HQ and seven units on empty
land with no adjacent HQ. Recruit `max(3, floor(territories / 3))` plus complete region
bonuses. Spend all recruits, splitting as desired. Expand across a border into empty land or
attack a neighbor, always leaving a garrison. Repeat or stop. Optionally maneuver once through
friendly land, leaving at least one unit in the starting territory, then pass.

The attacker commits 1–3 dice. The defender chooses 1–2 up to their unit count. Compare
descending pairs, with ties favoring defense. Only occupied HQs score one star each, including
your own. The defender loses the star immediately when the HQ empties. Derive stars from
occupied HQs. Four stars or last player standing wins. Duels and three-seat games require elimination.

Ask the owner to confirm the proposed fixes before coding. Apply the same three-die cap
to opening and repeat attacks. End immediately on final elimination. Preserve combat
elimination and clarify the historical reentry path for noncombat losses before enabling decay.

Reserve disconnected seats and pause whenever the absent player must decide. Keep moves
untimed. Review the [proposed resignation rule](SECURITY.md#disconnecting-and-leaving)
separately. A confirmed departure eliminates the player and can end a duel.

## 2. Share examples and assign owners

The coordinator publishes synthetic exchanges using Hub’s
[message format](../../apps/gameserver/internal/protocol/message.go). Include admission,
ready, setup, recruitment, battle, movement, refusal, refresh and results. Show stable seat
and territory IDs, ownership, HQs, units, stars, remaining recruits, phase, turn owner, next
actor, legal actions and count limits in each player’s view.

**Proposed four-seat example.** Ada holds three HQs and has four units in Alaska (ID 29) across the Pacific from Ben’s
last HQ in Kamchatka (ID 9). Ben has one unit there and holds other land. Both remaining players have
land and no HQs.

| Direction         | Example                                                                                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ada to server     | `attack` with `expectedRevision=12`, `from=29`, `to=9`, `dice=3`.                                                                                           |
| Server to players | `game_state` revision 13, Ada’s turn, Ben must defend Kamchatka against three dice from Alaska.                                                             |
| Ben to server     | After refreshing and recovering that decision, send `defend` with `expectedRevision=13`, `dice=1`.                                                          |
| Server to players | Revision 14. Ada rolls 6, 4, 1 against Ben’s 5. Only the highest pair counts. Kamchatka empties. Ben loses his star but stays in play. Ada still has three. |

Freeze these examples and the map version first. Then run the Go, client and QA work in
parallel. The coordinator integrates only after the examples agree across all three.
Use one branch per writer. Each owner returns changed paths, tests and open decisions.

- **Go owner** — Own `apps/gameserver/games/risikonline/`. Keep the graph, rules, injected dice
  and legal actions independent of sockets. Implement [Game](../../apps/gameserver/internal/interfaces/interfaces.go)
  around them. Hub serializes moves through `Room.Run`. Avoid nested calls.
- **Client owner** — Own `apps/risikonline/`. Use React, strict TypeScript, Vite, Nx and Vitest.
  Build against the examples while Go progresses. Read response batches in order. Enable play
  after room confirmation and game admission. Render server decisions and keep selections local
  until confirmed.
- **Independent QA** — Write black-box scenarios from the agreed examples. Return reproducible
  failures to each owner. Keep expected outcomes independent of the engine.
- **Coordinator** — Own shared edits. Under `apps/gameserver`, add development registration in
  `cmd/server/main.go`, a strategy in `internal/playtest/strategies.go` and a `TestPlaythrough`
  case in `cmd/server/playthrough_test.go`. Have automated players choose legal moves, answer
  defenses and end turns. Add the root `tsconfig.json` reference and necessary lockfile changes.

### Split work without overlapping edits

Once the coordinator freezes sample messages and package interfaces, assign the following
work on separate branches. Keep each test with its owner.

| Owner        | Files within the game package or client | Depends on                          | Evidence to hand back                                  |
| ------------ | --------------------------------------- | ----------------------------------- | ------------------------------------------------------ |
| Map          | Go board data and traversal             | Original map and ID list            | Full pair comparison and route tests                   |
| Combat       | Go dice comparison and losses           | Accepted battle examples            | Fixed rolls, tie cases and rejected counts             |
| Turn rules   | Go match state and commands             | Map and combat interfaces           | Both win paths, pass and elimination                   |
| Room adapter | Go Hub callbacks and player views       | Command and view examples           | Reconnect before and after defense, admission failures |
| World view   | Client map and controls                 | Route examples and artwork decision | Phone and desktop crossing walkthrough                 |
| Guest client | Client transport, lobby and session     | Admission and snapshot examples     | Refresh, stale replies and tab replacement             |
| Match screen | Client turn and battle controls         | Sample player views                 | Both sides of the pending defense                      |
| QA           | Independent scenarios and review notes  | Approved design                     | Discrepancies listed by move and revision              |

Go and client leads own their package entry points. Integrate the map and combat with
turn rules before attaching real rooms. Connect the world view and match screen to the
guest client using sample messages first. The coordinator then connects both sides.

## 3. Prove the decision over real sockets

### Prepare a repeatable match

The **room adapter owner** supplies a test-only game constructor behind a
`risikonline_test` build tag. After admission and readiness, bind the guest sessions
to seats in join order and load the following position instead of shuffling and playing
setup. Expose no client command or ordinary server option to load a position.

| Seat order | Original HQ | Current holdings and units             |
| ---------- | ----------- | -------------------------------------- |
| Ada        | Ontario     | Ontario 1, Brazil 1, India 1, Alaska 4 |
| Ben        | Kamchatka   | Kamchatka 1, Mongolia 1                |
| Cy         | Brazil      | Egypt 1                                |
| Dee        | India       | Iceland 1                              |

All other territories are neutral and empty. Start at revision 12 in Ada's attack and
expand phase, after setup and recruitment. No recruits, items or pending battle remain.

The **combat owner** injects [Hub's dice.Roll](../../apps/gameserver/internal/dice/dice.go).
After a valid defense, roll the attacker's dice first. The **coordinator** adds a tagged
`cmd/server/risikonline_test.go` using [startTestServer](../../apps/gameserver/cmd/server/isolation_test.go#L57)
and the test constructor. Run both endings automatically over WebSockets with
`go test -tags risikonline_test ./cmd/server -run TestRisikOnlineBattle -count=1`.
For manual runs, have the harness print the local WebSocket URL and wait for the browser
players to finish. Keep that mode opt-in so automated tests never wait for a human.

Before each run set `dice.Script("6,4,1,5")` and clear it with `dice.Script("")` on cleanup.
Run serially in an isolated process because all rooms share the script. The development
[server](../../apps/gameserver/cmd/server/main.go#L69-L80) accepts the same rolls through
`STAGE=development DICE=6,4,1,5`. That setting controls dice only.

### Run each ending from a fresh room

For **each** ending, start a new seeded match and reset the dice. Connect Ada and Ben
in separate browsers and seat Cy and Dee with test clients. Replay the exchange above.
Refresh Ben at revision 13. Ada sees whom she is waiting for. Restore Ben's choice without
advancing the match revision or rolling. Resolve once and verify revision 14 before continuing.

1. Ada ends her campaign. Kamchatka stays empty, the HQ remains visible and nobody wins.
2. Ada sends `expand` from Alaska to Kamchatka with three units. One stays in Alaska. All four screens show
   Ada’s fourth star and immediate win.

Repeat with two units in Kamchatka. Test one defense die, then two in a fresh run with
`6,4,1,5,4`. The tied fours cost Ada one unit and Ben loses one to the six.

For a duel, keep Ada with Ontario and Alaska and Ben with Kamchatka. Remove the other
seats, their HQ markers and all other units. Under the proposed ruling, clearing Kamchatka
ends the match before occupation. Reject stale, duplicate, wrong-actor and post-win
commands without changing state or consuming dice.

## 4. Verify the world map independently

Compare all 861 distinct pairs in both directions against the pinned source. Exactly 82
pairs connect and 779 do not. Compare identities as well as counts. Repeat with HQ placement,
neutral expansion, combat and friendly maneuvers. Verify the client highlights only legal
destinations and the server independently validates every move.

Test Alaska–Kamchatka at both edges, Brazil–North Africa and Siam–Indonesia. Reject
Japan–China as a direct move. Block a Greenland–Great Britain maneuver when Iceland is
neutral and no other friendly route exists. Check pan, zoom, route preview, deselection,
units, HQs and battle markers on desktop and touch. Repeat after reconnecting.

## 5. Finish and verify

- Table-test setup for 2–5, income, split recruitment, repeated expansion, dice ties,
  friendly routes and blocked paths. Reject a maneuver that empties its source, including
  an HQ. Test resignation during defense and last-seat lobby cleanup over WebSockets.
  Check every territory on a narrow phone. Keep crossings,
  counts and HQs legible without color. Test keyboard selection, cancel and recovery.
- From `apps/gameserver` run `go test ./...` and `go test ./cmd/server -run TestPlaythrough -v`.
  Complete WebSocket matches at each player count, including both wins and a reconnect. From
  the root run `nx run-many -p risikonline -t typecheck lint test build`.
- Start `STAGE=development PORT=6970 go run ./cmd/server` in the server directory and
  `VITE_GAMESERVER_URL=http://localhost:6970 nx serve risikonline --port 4270` from the root.
  For phones substitute the development machine’s LAN address and serve on that interface.
  Finish a four-person match. Record duration, defense waits, scoring confusion and rematch interest.

Attach test results, a sanitized replay and `git diff --name-status origin/master...HEAD`.
Review every shared hunk. Verify zero changes to routing, rooms, sessions, registry, interfaces,
Go dependencies, other games and deployment. Report any mismatch separately for review.

After the base playthroughs, test the [original drop settings](https://github.com/drdreo/risikonline/blob/45a39eb/data/gameConfig.json)
and items in a separate change. Cover rounds 2–15, immediate and delayed collection,
private information, bonus recruits, decay and last-unit loss. A base-only build cannot
claim full gameplay parity. Keep any future offline training outside the Go server project.
