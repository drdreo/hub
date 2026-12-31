/** All places, and which one a table plays in. */
import type { State } from "../game/engine.ts";
import { bar } from "./bar/info.ts";
import { beisl } from "./beisl/info.ts";
import { club } from "./club/info.ts";
import type { PlaceInfo } from "./place.ts";
import { riesenrad } from "./riesenrad/info.ts";
import { standl } from "./standl/info.ts";

/** A new place: write its folder and add it here. The server does not need to know it. */
export const PLACES: readonly PlaceInfo[] = [beisl, bar, club, standl, riesenrad];
/** Not a place but a plan: move on after every round. */
export const TOUR = "tour";

/** FNV-1a. Everybody at a table gets the same number without asking the server. */
function hash(s: string) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
    // The last characters barely reach the low bits, so stir once more.
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d);
    return (h ^ (h >>> 13)) >>> 0;
}
/** Which round the place is for: in the lobby that is the next one. */
export const roundOf = (s: Pick<State, "phase" | "round">) => s.round + Number(s.phase === "lobby");
/**
 * Where this table plays. `choice` is what somebody picked in the lobby: a place, the tour, or nothing.
 * Without a choice the name of the table decides, so every table has a place of its own and keeps it.
 */
export function placeOf(choice: string, table: string, round: number): PlaceInfo {
    const picked = PLACES.find(p => p.id === choice);
    if (picked) return picked;
    // The tour visits every place once before it starts over, and starts somewhere else for every table.
    const step = choice === TOUR ? Math.max(0, round) : 0;
    return PLACES[(hash(table) + step) % PLACES.length]!;
}
