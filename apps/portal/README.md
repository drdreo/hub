# Portal

All games on one page: <https://hub.drdreo.com>. Every game is a matchbox with a hole in its label. Turn the box to read players and time, tap it to fall through the hole into the game.

## Add a game

Add one entry to `src/games.ts`. Label, hole, scene, search and the plain list of links come from it. For its own look, add a label in `src/box/labels.ts` and a scene in `src/box/scenes.ts`. A game without an address is shown as "coming".

## Work on it

`nx serve portal` opens it on port 4390, also for phones in the same network. The switches below do not exist in production.

| Switch       | What it does                                                     |
| ------------ | ---------------------------------------------------------------- |
| `?local`     | stand-in pages instead of the live games. Use it, they are small |
| `?many=30`   | 30 games, to see how the page grows                              |
| `?slow=4000` | a game that loads 4 seconds longer                               |
| `?land=stay` | plays in the frame instead of going to the real address          |

`?table=teal` shows a teal table, also in production.

## Why the game is not played in the frame

During the dive the real game loads in a frame behind the box. Then the browser goes to the real address. In a frame, the address bar shows the portal, so friends cannot join by link, and a reload leaves the room.

## Deployment

CI deploys `master` as the Cloudflare Worker `portal`, static files only. `hub.drdreo.com` is assigned to it in the Cloudflare dashboard.
