# World map and sea routes

[Design overview](README.md) · [Match rules](RULES.md)

Use the [original map data][map] at `45a39eb` as the authority for legal moves.
The [server][server] loads the connections explicitly. The [inline SVG][art] draws the
world and its crossings. A coastline, gap or shared pixel never creates or removes a route.

## What the source contains

| Checked against the original repository   | Result                                                                                                                                 |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| [Country IDs][ids] matched to map entries | 42 distinct IDs, 0 through 41, in the same order                                                                                       |
| Neighbors                                 | 164 directed entries, 82 reciprocal pairs, no duplicates or self-links                                                                 |
| Continents                                | Every territory belongs to one continent. Asia 12, Europe 7, North America 9, Africa 6, Australia 4, South America 4.                  |
| [SVG territory paths][art]                | All 42 IDs match. Each has a unit, battle and HQ anchor. Preserve the historical key `NEWGUNIEA` when mapping to the label New Guinea. |

These checks compare source data. The rendered map and interactions still need testing.
Start with the existing SVG as the visual reference. If the original artwork is available
for reuse, retain its geometry and separate it from Angular. A redrawn world must pass
the same checks. Keep the original country identities and [continent bonuses](RULES.md#the-original-board).

## Trace the crossings

The [SVG crossing marks][lines] are visual guides. Alaska and Kamchatka have two line
segments at opposite edges for **one** move. Highlight both endpoints together. Let a player
select the far side by name without having to drag across the world.

| Check in both directions                               | Expected behavior                                                                                                               |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Alaska ↔ Kamchatka                                     | One step even at the edge. An HQ on either side prevents adjacent HQ placement across the Pacific.                              |
| Brazil ↔ North Africa                                  | Expand across the Atlantic into empty land or attack if a rival holds the destination.                                          |
| Greenland ↔ Iceland ↔ Great Britain                    | Two steps. A friendly maneuver works through friendly Iceland. With no other friendly path, neutral or enemy Iceland blocks it. |
| Siam ↔ Indonesia                                       | One step. Preserve the sole entry into Australia from outside that continent.                                                   |
| Japan ↔ Kamchatka and Japan ↔ Mongolia                 | Both neighbors are reachable. Japan cannot attack China directly.                                                               |
| Madagascar ↔ East Africa and Madagascar ↔ South Africa | Both routes survive. No direct move to Egypt.                                                                                   |

## How to verify a port

1. Compare each territory's complete, sorted neighbor list with the pinned data. Check all
   861 unordered pairs in both directions, including the 779 pairs without a direct edge.
   A total of 82 alone would miss a swapped crossing. Compare region membership and bonuses too.
2. Repeat each adjacency case with an empty target, rival target and friendly target.
   Verify HQ spacing, expansion, attack and connected maneuvers against the same graph.
   Compare server decisions with client highlights. Require the server to reject invalid moves.
3. On desktop and phone, exercise the [original map interactions][client]. Pan, zoom,
   select a territory, inspect legal destinations, preview the route and deselect.
   Provide touch and keyboard equivalents for hover. Moving the viewport must never submit a move.
4. At both zoom extremes verify ownership, unit counts, HQ markers, battle endpoints and
   the active player. Include small islands and the Pacific crossing. Reconnect during
   defense and check that both players still see the right endpoints and pending decision.

[map]: https://github.com/drdreo/risikonline/blob/45a39eb/data/map.ts
[ids]: https://github.com/drdreo/risikonline/blob/45a39eb/enums/countries.enum.ts
[server]: https://github.com/drdreo/risikonline/blob/45a39eb/server/models/GraphMap.ts#L330-L350
[art]: https://github.com/drdreo/risikonline/blob/45a39eb/client/src/app/game/map/map.component.html#L40-L293
[lines]: https://github.com/drdreo/risikonline/blob/45a39eb/client/src/app/game/map/map.component.html#L296-L346
[client]: https://github.com/drdreo/risikonline/blob/45a39eb/client/src/app/game/map/map.component.ts
