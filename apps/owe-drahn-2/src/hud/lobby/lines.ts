/** What the lobby says. Plain functions, so the words can be tested. */
import type { Player } from "../../game/engine.ts";
import type { Bet } from "../../net/extras.ts";
import type { Seen } from "../../net/watch.ts";
import { PLACES, TOUR } from "../../places/index.ts";

/** For whoever does not say what they are called. */
export const NAMES = "Gustl Traudl Hansi Zenzi Ferdl Loisl Pepi Wastl Hilde Seppi".split(" ");

/** Somebody else changed something for everybody. */
export interface Told {
    from: string;
    about: "stake" | "place";
}
export const chips = (n: number) => (n === 1 ? "1 chip" : `${n} chips`);

/** On the folded stake. */
export const stakeTag = (n: number) => (n ? `${chips(n)} each` : "for the honour");

/** The big button. After somebody else changed the stake it says what I would agree to. */
export const readyLabel = (ready: boolean, stake: number, changed: boolean) =>
    ready
        ? "Wait, not yet"
        : !changed
          ? "Passt, I'm in"
          : stake
            ? `Passt, ${chips(stake)}`
            : "Passt, for free";

export function news(told: Told, name: string, stake: number, place: string): string {
    if (told.about === "stake") return `${name} made it ${stake ? chips(stake) : "free"}. Still in?`;
    if (place === TOUR) return `${name} ordered a Beisltour.`;
    const there = PLACES.find(p => p.id === place)?.name;
    return there ? `${name} says: off to the ${there}.` : `${name} lets the name decide.`;
}

/** Who holds things up. */
export function standing(players: readonly Player[], me: string | null): string {
    const waiting = players.filter(p => !p.ready && p.id !== me).map(p => p.name);
    if (players.length < 2) return "You need somebody to lose against.";
    if (!waiting.length)
        return players.find(p => p.id === me)?.ready ? "Here we go." : "Everybody is waiting for you.";
    if (players.find(p => p.id === me)?.ready)
        return `Waiting for ${waiting.length > 2 ? `${waiting.length} slowpokes` : waiting.join(" and ")}.`;
    const ready = players.length - waiting.length - 1;
    return ready ? `${ready} of ${players.length} are ready.` : "Nobody is ready yet.";
}

/** Before sitting down. null: the server does not say, undefined: still asking. */
export function whoIsThere(seen: Seen | null | undefined): string {
    if (seen?.away) return "They're gone for a moment. Your seat is free.";
    if (!seen?.count) return "One seat is yours.";
    if (!seen.peek)
        return seen.count === 1
            ? "One is there already, waiting."
            : `${seen.count} are there already. One seat is yours.`;
    if (seen.peek.phase === "playing")
        return "They're mid-round. Come in and watch, you're in for the next one.";
    const names = seen.peek.players.filter(p => !p.bot && p.connected).map(p => p.name),
        more = names.length - 2;
    if (names.length === 1) return `${names[0]} is there already, waiting.`;
    if (more < 1) return `${names.join(" and ")} are waiting.`;
    return `${names[0]}, ${names[1]} and ${more} more are waiting.`;
}

/** Everybody is in, but a question is still open. The table waits a few seconds for it. */
export const owesAnswer = (bets: readonly Bet[], name: (id: string) => string) => {
    const b = bets.find(b => b.status === "open");
    return b ? `${name(b.to)} still owes ${name(b.from)} an answer.` : "";
};
/** Every bet that is on, as seen from one seat. `mark` is the same on both mats. */
export const chipsOn = (id: string, bets: readonly Bet[]) =>
    bets
        .filter(b => b.status === "on")
        .map((b, i) => ({ b, mark: i % 4 }))
        .filter(({ b }) => b.from === id || b.to === id)
        .map(({ b, mark }) => ({
            id: b.id,
            mark,
            amount: b.amount,
            against: b.from === id ? b.to : b.from
        }));

/** The link that is sent around carries who sent it: "3-Resi" is Resi with face 3. */
export const invitedBy = (look: number, name: string) => `${look}-${name}`;
export function readInvitedBy(raw: string | null): { look: number; name: string } | null {
    const m = /^(\d{1,2})-(.+)$/u.exec(raw ?? "");
    const name = [...(m?.[2] ?? "").trim()].slice(0, 16).join("");
    return m && name ? { look: Number(m[1]), name } : null;
}
export const shareText = (name: string) => `One die. Over 15 you're dead. ${name} kept you a seat.`;

/** How many tiles stand side by side, on a short phone and on a tall one with room for more rows. */
export const columns = (tiles: number) =>
    tiles <= 3 ? [3, 3] : [tiles <= 8 ? 4 : 5, tiles <= 6 ? 3 : tiles <= 12 ? 4 : 5];
