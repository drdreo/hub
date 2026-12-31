/** What the controls have to say, worked out from the state alone. No React in here, so it can be tested. */
import { LIMIT, OWE_MIN, present, type Player, type State } from "../../game/engine.ts";
import type { Bet } from "../../net/extras.ts";

/** A 3 is free, so it never kills. */
export const kills = (count: number) => [1, 2, 4, 5, 6].filter(n => count + n > LIMIT);
export const hot = (count: number) => count >= OWE_MIN;

/** "4, 5 and 6" */
export const list = (xs: (string | number)[]) =>
    xs.length < 2 ? String(xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
export const lives = (n: number) => (n ? `${n} ${n > 1 ? "lives" : "life"}` : "dead");
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

/** Everybody in turn order, beginning with whoever rolls. The dead come last. */
export function queue(s: State): Player[] {
    const at = Math.max(
            0,
            s.players.findIndex(p => p.id === s.turn)
        ),
        round = [...s.players.slice(at), ...s.players.slice(0, at)];
    return [...round.filter(p => p.lives), ...round.filter(p => !p.lives)];
}

/** "then Franzl, then you" */
export function after(s: State, me: string): string {
    const next = queue(s)
            .filter(p => p.lives)
            .slice(1),
        mine = next.findIndex(p => p.id === me);
    if (!next[0]) return "";
    if (mine === 0) return "then you";
    if (mine < 0) return `then ${next[0].name}`;
    // Nobody needs the next name when it is still that far, and the line has to fit.
    if (mine > 4) return `${mine} more, then you`;
    return `then ${next[0].name}${mine > 1 ? ` and ${mine - 1} more` : ""}, then you`;
}

/** The ones who may go next. Fewest lives first, because that is the question in your head. */
export const victims = (s: State, me: string) =>
    queue(s)
        .filter(p => p.lives && p.id !== me)
        .sort((a, b) => a.lives - b.lives);

/** Why this player cannot owe drahn now, or null when nothing is in the way. */
export function locked(count: number, mine: number): { short: string; long: string } | null {
    if (mine <= 1)
        return { short: "last life, sorry", long: "That's your last life. It's not for sale." };
    if (count < OWE_MIN)
        return { short: `from ${OWE_MIN} up`, long: `Only from ${OWE_MIN}. You're at ${count}.` };
    return null;
}

/** The running bet between me and somebody else. */
export const betWith = (bets: Bet[], me: string, id: string) =>
    bets.find(
        b =>
            b.status === "on" && id !== me && [b.from, b.to].includes(id) && [b.from, b.to].includes(me)
    );
/** What I have riding on this round. */
export const riding = (bets: Bet[], me: string) =>
    bets
        .filter(b => b.status === "on" && (b.from === me || b.to === me))
        .reduce((n, b) => n + b.amount, 0);

/** "3 still alive, 9 lives between them" */
export function fact(s: State): string {
    const left = s.players.filter(p => p.lives);
    return `${left.length} still alive, ${left.reduce((n, p) => n + p.lives, 0)} lives between them`;
}

const nth = (n: number) => ["first", "second", "third", "fourth", "fifth", "sixth"][n - 1] ?? `${n}th`;
export interface Bill {
    lines: { what: string; n: number }[];
    total: number;
    /** "third of four". Empty if nobody can say. */ place: string;
}
/** What the round cost or paid me. `fallen` is who died, first one first. */
export function bill(o: {
    me: string;
    players: number;
    fallen: string[];
    /** Those of them whose order is not known. */ early?: string[];
    stake: number;
    bets: Bet[];
    name(id: string): string;
}): Bill {
    const at = o.fallen.indexOf(o.me),
        lines = [{ what: "Stake", n: at < 0 ? o.stake * (o.players - 1) : -o.stake }];
    for (const b of o.bets) {
        if ((b.status !== "won" && b.status !== "lost") || (b.from !== o.me && b.to !== o.me)) continue;
        const won = (b.status === "won") === (b.from === o.me);
        lines.push({
            what: `Bet with ${o.name(b.from === o.me ? b.to : b.from)}`,
            n: won ? b.amount : -b.amount
        });
    }
    return {
        lines,
        total: lines.reduce((n, l) => n + l.n, 0),
        place:
            at < 0
                ? "last one standing"
                : (o.early?.length ?? 0) > 1 && o.early!.includes(o.me)
                  ? ""
                  : `${nth(o.players - at)} of ${count(o.players)}`
    };
}
const count = (n: number) =>
    ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][n] ?? String(n);
/** Other people's bets, for the paper: "Resi took 10 off Sepp." */
export const gossip = (bets: Bet[], me: string, name: (id: string) => string) =>
    bets
        .filter(b => (b.status === "won" || b.status === "lost") && b.from !== me && b.to !== me)
        .map(b => {
            const [up, down] = b.status === "won" ? [b.from, b.to] : [b.to, b.from];
            return `${name(up)} took ${b.amount} off ${name(down)}.`;
        });

/** What happened while this phone was away. */
export function missed(was: State, now: State, me: string): string {
    const said: string[] = [],
        I = now.players.find(p => p.id === me);
    if (now.round !== was.round)
        said.push(now.phase === "playing" ? "a new round started" : "a round went by");
    else if (now.phase === "over" && was.phase === "playing") {
        const w = now.players.find(p => p.id === now.winner);
        said.push(w ? `${w.id === me ? "you" : w.name} won the round` : "the round ended");
    }
    if (now.round === was.round)
        for (const p of now.players) {
            const before = was.players.find(o => o.id === p.id);
            if (!before || p.lives >= before.lives) continue;
            const who = p.id === me ? "you" : p.name,
                lost = before.lives - p.lives;
            said.push(
                p.lives ? `${who} lost ${lost === 1 ? "a life" : `${lost} lives`}` : `${who} died`
            );
        }
    for (const o of was.players) if (!now.players.some(p => p.id === o.id)) said.push(`${o.name} left`);
    if (now.phase === "playing" && now.round === was.round && now.total !== was.total)
        said.push(`the count went from ${was.total} to ${now.total}`);
    if (!said.length) return "";
    return `While you were gone: ${said.join(", ")}.${
        I?.lives && now.phase === "playing" ? ` You have ${I.lives}.` : ""
    }`;
}

/** For the ears: everything a look at the screen would tell. */
export function spoken(s: State, count: number, me: string): string {
    const I = s.players.find(p => p.id === me);
    if (!I || s.phase !== "playing" || s.turn !== me) return "";
    if (s.choosing) return "Down to 0. Who goes next? Or roll yourself.";
    const k = kills(count);
    return `Your turn. Count ${count}. ${
        k.length ? `${list(k)} ${k.length > 1 ? "kill" : "kills"}` : "Nothing kills yet"
    }. ${lives(I.lives)}.`;
}

/** "3 of 5 are in". Whoever is away plays along without being asked, so nobody waits for them. */
export const whoIsIn = (s: State) => {
    const here = present(s),
        n = here.filter(p => p.ready).length;
    return `${n} of ${here.length} ${n === 1 ? "is" : "are"} in`;
};
