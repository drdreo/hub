/**
 * The rules of Owe Drahn, as a pure reducer. No clocks, no sockets, no Math.random.
 * The same file runs in the Cloudflare room, in solo play in the browser, and in the balance sims.
 */
export const LIMIT = 15;
export const OWE_MIN = 10;
export const START_LIVES = 6;
/** Best with fewer than 10. This only keeps a table from growing without end. */
export const MAX_PLAYERS = 30;

/** How a player threw the die. Cosmetic: it is replayed on every screen and never affects the result. */
export interface Throw {
    /** Direction on the table in radians, 0 = away from the thrower. */ angle: number;
    /** 0..1 */ power: number;
    /** -1..1 */ spin: number;
}
export interface Player {
    id: string;
    name: string;
    bot: boolean;
    connected: boolean;
    /** Theirs alone and stable while seated: use for colour and character. */ look: number;
    lives: number;
    ready: boolean;
    wins: number;
}
export interface State {
    phase: "lobby" | "playing" | "over";
    players: Player[];
    /** The count. 0..15 while alive. */ total: number;
    turn: string | null;
    /** The current player just turned it down: they may roll or hand the turn to anyone alive. */ choosing: boolean;
    winner: string | null;
    round: number;
    rolls: number;
}
/** `hold`: something else has to happen before the next round, even if everybody is ready. Only the table knows what. */
type Hold = { hold?: boolean };
export type Action =
    | ({
          type: "join";
          id: string;
          name: string;
          bot?: boolean;
          /** The one they want. */ look?: number;
      } & Hold)
    | ({ type: "leave"; id: string } & Hold)
    | ({ type: "connection"; id: string; connected: boolean } & Hold)
    /** In the lobby, or for the next round right after the last one. */
    | ({ type: "ready"; id: string; ready: boolean } & Hold)
    /** Somebody changed the chips per round, which are kept outside: everybody else has to agree again. */
    | { type: "stake"; id: string }
    | { type: "roll"; id: string; throw?: Throw }
    | { type: "owe"; id: string }
    | { type: "choose"; id: string; target: string }
    | ({ type: "reset" } & Hold)
    /** Whatever held the start is out of the way. */
    | { type: "go" };

/** The turn clock played for somebody who is there. The table adds this, the rules know no clocks. */
type Slept = { slept?: true };
export type GameEvent =
    | { type: "joined"; id: string }
    | { type: "left"; id: string; name: string }
    | { type: "readied"; id: string; ready: boolean }
    | { type: "started"; first: string; round: number }
    /** `counted` is false for a 3: it is free. `seed` drives the replayed throw. */
    | ({
          type: "rolled";
          id: string;
          die: number;
          before: number;
          total: number;
          counted: boolean;
          bust: boolean;
          throw: Throw;
          seed: number;
      } & Slept)
    | { type: "died"; id: string; total: number; livesLost: number; alive: number }
    | ({ type: "owed"; id: string; from: number; lives: number } & Slept)
    | ({ type: "chose"; id: string; target: string } & Slept)
    | { type: "turn"; id: string; from: string | null; why: "start" | "next" | "chosen" }
    | { type: "over"; winner: string }
    | { type: "reset" };

export type Rng = () => number;
export class RuleError extends Error {}

export const newState = (): State => ({
    phase: "lobby",
    players: [],
    total: 0,
    turn: null,
    choosing: false,
    winner: null,
    round: 0,
    rolls: 0
});
export const player = (s: State, id: string | null) => s.players.find(p => p.id === id);
export const alive = (s: State) => s.players.filter(p => p.lives > 0);
/** Whom the next round waits for. Whoever is away plays along without being asked. */
export const present = (s: State) => s.players.filter(p => p.bot || p.connected);
/** Between rounds: nobody is missing any more. After a round nobody waits for whoever is away. */
const allReady = (s: State) => {
    const here = present(s);
    return (
        s.phase !== "playing" &&
        here.length > 1 &&
        (s.phase === "over" ? here : s.players).every(p => p.ready)
    );
};
/** The same at a table with a person. Bots are always ready, and left alone they wait for one. */
export const allIn = (s: State) => allReady(s) && present(s).some(p => !p.bot);
/** The round goes on without the people at the table: all of them are dead. */
export const onlyBots = (s: State) =>
    s.phase === "playing" && s.players.some(p => !p.bot) && alive(s).every(p => p.bot);
export const canOwe = (s: State, id: string) =>
    s.phase === "playing" &&
    s.turn === id &&
    !s.choosing &&
    s.total >= OWE_MIN &&
    (player(s, id)?.lives ?? 0) > 1;
/** Chance that the next roll kills, in 0..1. */
export const bustChance = (total: number) => [1, 2, 4, 5, 6].filter(d => total + d > LIMIT).length / 6;

const int = (rng: Rng, n: number) => Math.min(n - 1, Math.floor(rng() * n));

export function step(prev: State, a: Action, rng: Rng): { state: State; events: GameEvent[] } {
    const s: State = { ...prev, players: prev.players.map(p => ({ ...p })) };
    const ev: GameEvent[] = [];
    const fail = (m: string): never => {
        throw new RuleError(m);
    };
    const must = (id: string) => player(s, id) ?? fail("You are not at this table.");
    const myTurn = (id: string) => {
        const p = must(id);
        if (s.phase !== "playing" || s.turn !== id) fail("Not your turn.");
        return p;
    };
    const nextAfter = (id: string) => {
        const i = s.players.findIndex(p => p.id === id);
        for (let k = 1; k <= s.players.length; k++) {
            const p = s.players[(i + k) % s.players.length]!;
            if (p.lives > 0 && p.id !== id) return p.id;
        }
        return id;
    };
    const pass = (from: string | null, to: string, why: "start" | "next" | "chosen") => {
        s.turn = to;
        s.choosing = false;
        ev.push({ type: "turn", id: to, from, why });
    };
    const finishIfLast = () => {
        const left = alive(s);
        if (s.phase !== "playing" || left.length > 1) return false;
        s.phase = "over";
        s.turn = null;
        s.choosing = false;
        s.total = 0;
        s.winner = left[0]?.id ?? null;
        if (left[0]) {
            left[0].wins++;
            ev.push({ type: "over", winner: left[0].id });
        }
        return true;
    };
    /**
     * The last missing "ready" can also come from a bot sitting down, or from the only one not ready leaving or
     * dropping.
     */
    const startIfReady = () => {
        if ("hold" in a && a.hold) return;
        if (!allIn(s) && !(a.type === "ready" && allReady(s))) return;
        s.phase = "playing";
        s.round++;
        s.total = 0;
        s.rolls = 0;
        s.winner = null;
        for (const x of s.players) {
            x.lives = START_LIVES;
            x.ready = x.bot; // used up: the round after this one needs a new yes
        }
        const first = s.players[int(rng, s.players.length)]!.id;
        ev.push({ type: "started", first, round: s.round });
        pass(null, first, "start");
    };

    switch (a.type) {
        case "join": {
            if (player(s, a.id)) break;
            if (s.phase !== "lobby") fail("This round is already running.");
            if (s.players.length >= MAX_PLAYERS) fail("This table is full.");
            const used = new Set(s.players.map(p => p.look));
            let look = a.look !== undefined && a.look >= 0 && a.look < MAX_PLAYERS ? a.look : 0;
            if (used.has(look)) for (look = 0; used.has(look);) look++;
            s.players.push({
                id: a.id,
                // By code point like the server, so an emoji is never cut in half.
                name: [...a.name.trim()].slice(0, 16).join("") || "Gast",
                bot: !!a.bot,
                connected: true,
                look,
                lives: START_LIVES,
                ready: !!a.bot,
                wins: 0
            });
            ev.push({ type: "joined", id: a.id });
            startIfReady();
            break;
        }
        case "leave": {
            const p = player(s, a.id);
            if (!p) break;
            const heir = s.turn === p.id ? nextAfter(p.id) : null;
            s.players = s.players.filter(x => x.id !== p.id);
            ev.push({ type: "left", id: p.id, name: p.name });
            if (!finishIfLast() && heir) pass(p.id, heir, "next");
            startIfReady();
            break;
        }
        case "connection":
            must(a.id).connected = a.connected;
            startIfReady();
            break;
        case "ready": {
            const p = must(a.id);
            if (s.phase === "playing") fail("The round is already running.");
            p.ready = a.ready;
            ev.push({ type: "readied", id: p.id, ready: p.ready });
            startIfReady();
            break;
        }
        case "stake": {
            const p = must(a.id);
            if (s.phase !== "lobby") fail("The round is already running.");
            for (const o of s.players)
                if (o.id !== p.id && !o.bot && o.ready) {
                    o.ready = false;
                    ev.push({ type: "readied", id: o.id, ready: false });
                }
            break;
        }
        case "roll": {
            const p = myTurn(a.id);
            const die = int(rng, 6) + 1,
                before = s.total,
                counted = die !== 3;
            const total = before + (counted ? die : 0),
                bust = total > LIMIT;
            s.rolls++;
            s.total = bust ? 0 : total;
            const t = a.throw;
            const clamp = (v: number, lo: number, hi: number) =>
                Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0));
            ev.push({
                type: "rolled",
                id: p.id,
                die,
                before,
                total,
                counted,
                bust,
                seed: int(rng, 2 ** 31),
                throw: t
                    ? {
                          angle: clamp(t.angle, -1.2, 1.2),
                          power: clamp(t.power, 0, 1),
                          spin: clamp(t.spin, -1, 1)
                      }
                    : { angle: (rng() - 0.5) * 0.9, power: 0.35 + rng() * 0.5, spin: rng() * 2 - 1 }
            });
            if (bust) {
                const livesLost = p.lives;
                p.lives = 0;
                ev.push({ type: "died", id: p.id, total, livesLost, alive: alive(s).length });
            }
            if (!finishIfLast()) pass(p.id, nextAfter(p.id), "next");
            break;
        }
        case "owe": {
            const p = myTurn(a.id);
            if (!canOwe(s, p.id))
                fail(p.lives <= 1 ? "Your last life is not for sale." : `Only from ${OWE_MIN} up.`);
            const from = s.total;
            p.lives--;
            s.total = 0;
            s.choosing = true;
            ev.push({ type: "owed", id: p.id, from, lives: p.lives });
            break;
        }
        case "choose": {
            const p = myTurn(a.id),
                t = must(a.target);
            if (!s.choosing) fail("Turn it down first.");
            if (t.lives <= 0) fail("Let the dead rest.");
            if (t.id === p.id) fail("Then just roll.");
            ev.push({ type: "chose", id: p.id, target: t.id });
            pass(p.id, t.id, "chosen");
            break;
        }
        case "reset": {
            s.phase = "lobby";
            s.total = 0;
            s.turn = null;
            s.choosing = false;
            s.winner = null;
            for (const p of s.players) {
                p.lives = START_LIVES;
                // Who wanted another round still does. Who is away at the end plays along, so nobody has to wait for
                // them.
                p.ready ||= p.bot || !p.connected;
            }
            ev.push({ type: "reset" });
            startIfReady();
            break;
        }
        case "go":
            startIfReady();
            break;
    }
    return { state: s, events: ev };
}
