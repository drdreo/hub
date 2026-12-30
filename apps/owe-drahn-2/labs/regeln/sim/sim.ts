/** Plays many rounds through the real rules and measures what a round feels like. */
import {
    alive,
    bustChance,
    newState,
    player,
    type Player,
    type Rng
} from "../../../src/game/engine.ts";
import { houseStep, up, type HAction, type HEvent, type House, type HState } from "../rules.ts";
import { solve, type Opt, type Solved } from "./solve.ts";

export type Mind = (s: HState, id: string, rng: Rng) => HAction;
export const rngOf = (seed: number): Rng => {
    let x = seed | 0;
    return () => {
        x = (x + 0x6d2b79f5) | 0;
        let t = Math.imul(x ^ (x >>> 15), 1 | x);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
    };
};
const cache = new Map<string, Solved>();
/** A player who never errs, for rules the solver knows. */
export function master(n: number, o: Opt): Mind {
    const key = n + JSON.stringify(o),
        S = cache.get(key) ?? solve(n, o);
    cache.set(key, S);
    const arg = (v: number[]) => v.reduce((b, x, k) => (x > v[b]! + 1e-9 ? k : b), 0);
    type Move = [type: "roll" | "owe" | "pass" | "choose" | "throw", seat: number];
    const think = (ask: string, L: number[], total: number): Move => {
        if (ask === "push") {
            const v = S.after(L, total);
            return [v.push > v.pass + 1e-9 ? "roll" : "pass", 0];
        }
        if (ask === "hand") {
            const k = arg(S.hand(L));
            return [k ? "choose" : "roll", k];
        }
        if (ask !== "turn") return ["choose", arg(S.aim(L, total))];
        const v = S.ask(L, total),
            k = arg(v.throwTo),
            t = v.throwTo[k]!;
        return t > v.roll && t > v.owe ? ["throw", k] : [v.owe > v.roll ? "owe" : "roll", 0];
    };
    const memo = new Map<string, Move>();
    return (s, id) => {
        const i = s.players.findIndex(p => p.id === id),
            seat = (k: number) => s.players[(i + k) % n]!,
            L = s.players.map((_, k) => seat(k).lives),
            ask = s.ask ?? (s.choosing ? "hand" : "turn"),
            at = `${ask}|${L.join()}|${s.total}`;
        let m = memo.get(at);
        if (!m) memo.set(at, (m = think(ask, L, s.total)));
        const target = seat(m[1]).id;
        return m[0] === "choose" || m[0] === "throw" ? { type: m[0], id, target } : { type: m[0], id };
    };
}
/** Seconds: the show of each event, then the thinking time. An assumption, not a measurement. */
const SHOW: Record<string, number> = {
    rolled: 1.6,
    died: 2.6,
    owed: 1.6,
    chose: 0.6,
    turn: 0.3,
    fifteen: 1.4,
    returned: 1.6,
    stole: 1,
    swapped: 1.4,
    cranked: 0.7,
    haunted: 0.8,
    thrown: 1
};
const THINK = { auto: 0.8, decide: 2.2 };

export interface Report {
    rounds: number;
    rolls: number;
    p90: number;
    minutes: number;
    /** Share of prompts with a real choice. */ decisions: number;
    /** Average chance the player on turn dies, per roll. */ deaths: number;
    /** Winner once stood alone at the bottom, 2+ lives behind the best. */ comeback: number;
    /** The sole leader in lives at the first death still wins. */ leader: number;
    /** Even share for that leader. */ leaderEven: number;
    /** Share of the round the average loser sat dead. */ watch: number;
    watchFirst: number;
    /** Nobody survived a roll with 50%+ death, nobody died with 4+ lives, and no last pair both on one life. */
    dull: number;
    hot: number;
    wins: number[];
    lostLives: number;
    /** Turns taken by the dead, per round. */ ghosts: number;
    ev: Record<string, number>;
}
export function measure(
    h: House,
    n: number,
    rounds: number,
    minds: (seat: number, round: number) => Mind,
    seed = 1
): Report {
    const rng = rngOf(seed);
    let rolls = 0,
        ghosts = 0,
        sec = 0,
        prompts = 0,
        choices = 0,
        comeback = 0,
        led = 0,
        ledWon = 0,
        ledEven = 0,
        watch = 0,
        watchFirst = 0,
        dull = 0,
        hot = 0,
        lost = 0,
        dead = 0;
    const lens: number[] = [],
        wins = new Array<number>(n).fill(0),
        ev: Record<string, number> = {};
    for (let g = 0; g < rounds; g++) {
        let s = up(newState());
        const act = (a: HAction): HEvent[] => {
            const r = houseStep(h, s, a, rng);
            s = r.state;
            return r.events;
        };
        for (let i = 0; i < n; i++) act({ type: "join", id: `p${i}`, name: `P${i}` });
        for (let i = 0; i < n; i++) act({ type: "ready", id: `p${i}`, ready: true });
        const first = s.players.findIndex(p => p.id === s.turn),
            mind = Object.fromEntries(s.players.map((p, i) => [p.id, minds(i, g)]));
        const low = new Set<string>();
        let leader: Player | null | undefined,
            drama = false,
            t = 0;
        const diedAt: Record<string, number> = {},
            sat: Record<string, number> = {},
            order: string[] = [];
        for (let guard = 0; s.phase === "playing"; guard++) {
            if (guard > 20000) throw new Error("endless");
            const id = s.turn!,
                before = s,
                a = mind[id]!(s, id, rng);
            const choice = s.ask !== null || s.choosing || (s.total >= 10 && player(s, id)!.lives > 1);
            prompts++;
            ghosts += +(s.ask === "ghost");
            choices += +choice;
            t += choice ? THINK.decide : THINK.auto;
            for (const e of act(a)) {
                t += SHOW[e.type] ?? 0;
                ev[e.type] = (ev[e.type] ?? 0) + 1;
                if (e.type === "rolled" && !e.bust && bustChance(e.before) >= 0.5) {
                    drama = true;
                    hot++;
                }
                if (e.type === "died") {
                    dead++;
                    lost += e.livesLost;
                    if (e.livesLost >= 4) drama = true;
                    diedAt[e.id] = t;
                    order.push(e.id);
                    if (leader === undefined) {
                        const best = Math.max(...alive(before).map(p => p.lives)),
                            top = alive(before).filter(p => p.lives === best);
                        leader = top.length === 1 ? top[0]! : null;
                        // A leader who is the first to die has lost, that counts too.
                        ledEven += leader ? 1 / n : 0;
                    }
                }
                if (e.type === "returned") {
                    sat[e.id] = (sat[e.id] ?? 0) + t - diedAt[e.id]!;
                    delete diedAt[e.id];
                }
            }
            const L = alive(s);
            if (L.length === 2 && L.every(p => p.lives === 1)) drama = true;
            const best = Math.max(...L.map(p => p.lives)),
                least = Math.min(...L.map(p => p.lives)),
                at = L.filter(p => p.lives === least);
            if (best - least >= 2 && at.length === 1) low.add(at[0]!.id);
        }
        for (const [id, at] of Object.entries(diedAt)) sat[id] = (sat[id] ?? 0) + t - at;
        watch += Object.values(sat).reduce((a, b) => a + b, 0) / (n - 1) / t;
        watchFirst += sat[order[0]!]! / t;
        rolls += s.rolls;
        lens.push(s.rolls);
        sec += t;
        comeback += +low.has(s.winner!);
        if (leader) {
            led++;
            ledWon += +(leader.id === s.winner);
        }
        dull += +!drama;
        wins[(s.players.findIndex(p => p.id === s.winner) - first + n) % n]!++;
    }
    lens.sort((a, b) => a - b);
    const R = rounds;
    return {
        rounds: R,
        rolls: rolls / R,
        p90: lens[Math.floor(R * 0.9)]!,
        minutes: sec / R / 60,
        decisions: choices / prompts,
        deaths: dead / R,
        comeback: comeback / R,
        leader: ledWon / led,
        leaderEven: ledEven / led,
        watch: watch / R,
        watchFirst: watchFirst / R,
        dull: dull / R,
        hot: hot / R,
        wins: wins.map(w => w / R),
        lostLives: lost / dead,
        ghosts: ghosts / R,
        ev: Object.fromEntries(Object.entries(ev).map(([k, v]) => [k, v / R]))
    };
}
/** Win share of one `hero` among players of another kind, moving seats every round. */
export function duel(h: House, n: number, rounds: number, hero: Mind, rest: Mind, seed = 5) {
    const rng = rngOf(seed);
    let won = 0;
    for (let g = 0; g < rounds; g++) {
        let s = up(newState());
        for (let i = 0; i < n; i++)
            s = houseStep(h, s, { type: "join", id: `p${i}`, name: "x" }, rng).state;
        for (let i = 0; i < n; i++)
            s = houseStep(h, s, { type: "ready", id: `p${i}`, ready: true }, rng).state;
        while (s.phase === "playing")
            s = houseStep(h, s, (s.turn === `p${g % n}` ? hero : rest)(s, s.turn!, rng), rng).state;
        won += +(s.winner === `p${g % n}`);
    }
    return won / rounds;
}
