# RisikOnline · modernizing the original game

**Keep the world map and the decisions players make on it.** Move the game into Hub so
friends can play a private match on current browsers. The original 42 territories, all
82 borders including sea routes, and the six continent bonuses are fixed requirements.
A visual refresh may change how a player sees a route. It must preserve every legal move.

[World map and sea routes](WORLD-MAP.md) · [Recovered rules and open questions](RULES.md)

## Why move the technology

A framework upgrade in the old application would couple the client rewrite to its network
protocol, account system and external services. Use the existing source as the behavior
reference. Rebuild the client and the rules in small steps in Hub, where games already have
room handling, reconnect support and a way to run complete matches over WebSockets.

Keep the game isolated in one browser app and one Go game package. Give the server authority
over rules and dice. Keep the existing game server interfaces and room lifecycle intact.
An automated player for testing can use the same legal moves as a guest. Learning experiments
can wait and would live outside the game server project.

## One turn that tests the migration

Use four seats. Ada controls three headquarters (HQs). Her four units in Alaska face Ben's
single unit at his HQ in Kamchatka. Ben still has land elsewhere. The other players hold
territories but no HQs. Alaska and Kamchatka are neighbors across the Pacific.

| Moment                                              | What both players should understand                                                               |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Ada selects Alaska                                  | Kamchatka is reachable in one move. The route continues across the edge of the map.               |
| Ada commits three dice                              | It is still Ada's turn. Ben chooses his defense. Refreshing his browser must recover that choice. |
| Ada rolls 6, 4, 1 against Ben's 5                   | Kamchatka is empty. The HQ marker stays. Ada still has three stars.                               |
| Ada passes                                          | Nobody wins. Another player may reach the empty HQ first.                                         |
| Alternatively, Ada moves three units into Kamchatka | One remains in Alaska. Ada holds four HQs and wins immediately.                                   |

Repeat with **two** defending units so Ben has a real choice between one and two dice.
Repeat on a phone. Both players should be able to trace the crossing, explain who acts
next and distinguish a cleared HQ from an occupied one without coaching.

## What to review

1. Compare the [map checks](WORLD-MAP.md) with the original client and server. A single
   missing crossing, extra neighbor or changed continent membership blocks parity.
2. Review [the proposed fixes](RULES.md#proposed-fixes) separately. Record the owner's
   decision on each before changing historical behavior. Leave other gameplay intact.
3. Prove a complete base match before restoring supply drops and items. Keep those features
   in scope for historical parity. A match with them disabled only tests the base loop.
4. Later, play a duel and a four-player match through both victory paths. Record elapsed
   time, waits for defense, reconnect failures, misunderstood moves and rematch interest.
   The original 30–90 minute estimate is a comparison point.

This is a design review. No implementation, asset migration or deployment is included.
