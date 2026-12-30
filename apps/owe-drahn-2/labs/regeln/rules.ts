/**
 * House rules for Owe Drahn, as small switches on top of the core. With every switch off this plays exactly like
 * src/game/engine.ts (rules.test.ts checks that). Lobby actions are handed to the core.
 */
import {
    alive,
    canOwe,
    LIMIT,
    OWE_MIN,
    player,
    RuleError,
    START_LIVES,
    step as coreStep,
    type Action,
    type GameEvent,
    type Rng,
    type State
} from "../../src/game/engine.ts";

export interface House {
    /** Take a. Burn a life to throw the count, as it stands, at anyone ("up": only at someone with more lives). */
    throwIt?: "anyone" | "up";
    /**
     * Take b. From 10 up the dead keep their turn: turn the count up by one or leave it. If the next player then
     * dies, they are back with one life, once per round.
     */
    ghosts?: boolean;
    /** Take c is "swap". After a safe roll that leaves the count at 10+, roll again. If you survive: */
    push?: "swap" | "steal" | "point";
    /** Killed: the dead pick one living player. If that one dies, they are back with one life. Once per round. */
    haunt?: boolean;
    /** Killed: leave the count on exactly 15 and everybody else loses a life, never their last. */
    exact?: boolean;
    /** Killed: the dying hand the count they died from to someone. */
    inherit?: boolean;
    lives?: number;
}
/** What the player on turn is being asked, beyond roll or owe. */
export type Ask = "push" | "swap" | "steal" | "point" | "haunt" | "inherit" | "ghost" | null;
export interface HState extends State {
    ask: Ask;
    /** ghost id -> host id */ haunts: Record<string, string>;
    /** Who already came back once this round. */ back: string[];
    /** Ghosts who had their turn since the last living player moved. */ lurk: string[];
}
export type HAction =
    | Action
    | { type: "crank"; id: string }
    | { type: "pass"; id: string }
    | { type: "throw"; id: string; target: string };
export type HEvent =
    | GameEvent
    | { type: "asked"; id: string; ask: Exclude<Ask, null> }
    | { type: "cranked"; id: string; total: number }
    | { type: "pushed"; id: string; from: number }
    | { type: "stole"; id: string; target: string; lives: number }
    | { type: "swapped"; id: string; target: string; lives: number; theirs: number }
    | { type: "haunted"; id: string; target: string }
    | { type: "returned"; id: string; host: string }
    | { type: "fifteen"; id: string; paid: string[] }
    | { type: "thrown"; id: string; target: string; total: number; lives: number };

export const up = (s: State): HState => ({ ask: null, haunts: {}, back: [], lurk: [], ...s }) as HState;
/** Whom the player on turn may point at for the current question. */
export function targets(s: HState, id: string) {
    const others = alive(s).filter(p => p.id !== id);
    if (s.ask === "swap") return others.filter(p => p.lives > (player(s, id)?.lives ?? 0));
    return s.ask === "steal" ? others.filter(p => p.lives > 1) : others;
}
export function throwTargets(h: House, s: HState, id: string) {
    const me = player(s, id);
    if (!h.throwIt || !me || s.ask || !canOwe(s, id)) return [];
    return alive(s).filter(p => p.id !== id && (h.throwIt === "anyone" || p.lives > me.lives));
}

type Move = Extract<HAction, { type: "roll" | "owe" | "choose" | "pass" | "throw" | "crank" }>;
const isMove = (a: HAction): a is Move =>
    ["roll", "owe", "choose", "pass", "throw", "crank"].includes(a.type);

export function houseStep(
    h: House,
    prev: State,
    a: HAction,
    rng: Rng
): { state: HState; events: HEvent[] } {
    if (!isMove(a)) {
        const r = coreStep(prev, a, rng),
            s = up(r.state),
            began = r.events.some(e => e.type === "started" || e.type === "reset");
        if (began && h.lives) for (const p of s.players) p.lives = h.lives;
        s.haunts = began
            ? {}
            : Object.fromEntries(
                  Object.entries(s.haunts).filter(([g, t]) => player(s, g) && player(s, t))
              );
        if (began) s.back = [];
        if (s.turn !== prev.turn || began) {
            s.ask = null;
            s.lurk = [];
        }
        return { state: s, events: r.events };
    }
    const s: HState = up({ ...prev, players: prev.players.map(p => ({ ...p })) });
    s.haunts = { ...s.haunts };
    s.back = [...s.back];
    s.lurk = [...s.lurk];
    const ev: HEvent[] = [];
    const fail = (m: string): never => {
        throw new RuleError(m);
    };
    const p = player(s, a.id) ?? fail("You are not at this table.");
    if (s.phase !== "playing" || s.turn !== p.id) fail("Not your turn.");
    /** The next seat with something to do. Ghosts count from 10 up; at 15 they can only lurk. */
    const next = () => {
        const i = s.players.findIndex(x => x.id === p.id);
        for (let k = 1; k <= s.players.length; k++) {
            const x = s.players[(i + k) % s.players.length]!;
            if (x.id === p.id) continue;
            if (x.lives > 0) return x.id;
            if (!h.ghosts || s.total < OWE_MIN || s.back.includes(x.id)) continue;
            s.lurk.push(x.id);
            if (s.total < LIMIT) return x.id;
        }
        return p.id;
    };
    const pass = (to = next(), why: "next" | "chosen" = "next") => {
        s.turn = to;
        s.choosing = false;
        s.ask = null;
        ev.push({ type: "turn", id: to, from: p.id, why });
        if (!player(s, to)!.lives) s.ask = "ghost";
    };
    const ask = (q: Exclude<Ask, null>) => {
        s.ask = q;
        s.choosing = q !== "push";
        ev.push({ type: "asked", id: p.id, ask: q });
    };
    const int = (n: number) => Math.min(n - 1, Math.floor(rng() * n));
    const clamp = (v: number, lo: number, hi: number) =>
        Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0));

    if (s.ask === "ghost") {
        if (a.type !== "crank" && a.type !== "pass") fail("The dead don't roll.");
        if (a.type === "crank") ev.push({ type: "cranked", id: p.id, total: ++s.total });
        pass();
        return { state: s, events: ev };
    }
    const lurking = s.lurk;
    s.lurk = [];
    switch (a.type) {
        case "crank":
            fail("Not while you live.");
            break;
        case "roll": {
            if (s.ask && s.ask !== "push") fail("Point at someone first.");
            const again = s.ask === "push";
            if (again) ev.push({ type: "pushed", id: p.id, from: s.total });
            const die = int(6) + 1,
                before = s.total,
                counted = die !== 3,
                total = before + (counted ? die : 0),
                bust = total > LIMIT,
                t = a.throw;
            s.rolls++;
            s.total = bust ? 0 : total;
            s.ask = null;
            s.choosing = false;
            ev.push({
                type: "rolled",
                id: p.id,
                die,
                before,
                total,
                counted,
                bust,
                seed: int(2 ** 31),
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
                for (const g of s.players)
                    if (s.haunts[g.id] === p.id || lurking.includes(g.id)) {
                        delete s.haunts[g.id];
                        s.back.push(g.id);
                        g.lives = 1;
                        ev.push({ type: "returned", id: g.id, host: p.id });
                    }
                const left = alive(s);
                if (left.length === 1) {
                    s.phase = "over";
                    s.turn = null;
                    s.total = 0;
                    s.winner = left[0]!.id;
                    left[0]!.wins++;
                    ev.push({ type: "over", winner: left[0]!.id });
                } else if (h.haunt && !s.back.includes(p.id)) ask("haunt");
                else if (h.inherit) {
                    s.total = before;
                    ask("inherit");
                } else pass();
                break;
            }
            if (h.exact && total === LIMIT) {
                const paid = alive(s).filter(x => x.id !== p.id && x.lives > 1);
                for (const x of paid) x.lives--;
                ev.push({ type: "fifteen", id: p.id, paid: paid.map(x => x.id) });
            }
            if (!again) {
                // No point tempting anyone when there is nothing to gain.
                if (h.push && total >= OWE_MIN && targets({ ...s, ask: h.push }, p.id).length)
                    ask("push");
                else pass();
            } else {
                ask(h.push!);
                // Nobody has a life to spare: the nerve was for show.
                if (!targets(s, p.id).length) pass();
            }
            break;
        }
        case "pass":
            if (s.ask !== "push") fail("You have to do something.");
            pass();
            break;
        case "owe": {
            if (s.ask) fail("Not now.");
            if (!canOwe(s, p.id))
                fail(p.lives <= 1 ? "Your last life is not for sale." : `Only from ${OWE_MIN} up.`);
            const from = s.total;
            p.lives--;
            s.total = 0;
            s.choosing = true;
            ev.push({ type: "owed", id: p.id, from, lives: p.lives });
            break;
        }
        case "throw": {
            if (!throwTargets(h, s, p.id).some(x => x.id === a.target)) fail("Not at them.");
            p.lives--;
            ev.push({ type: "thrown", id: p.id, target: a.target, total: s.total, lives: p.lives });
            pass(a.target, "chosen");
            break;
        }
        case "choose": {
            const t = player(s, a.target) ?? fail("You are not at this table.");
            if (!s.choosing) fail("Turn it down first.");
            if (t.lives <= 0) fail("Let the dead rest.");
            if (t.id === p.id) fail("Then just roll.");
            if (s.ask === "steal") {
                if (t.lives < 2) fail("Nobody's last life can be taken.");
                t.lives--;
                p.lives = Math.min(START_LIVES, p.lives + 1);
                ev.push({ type: "stole", id: p.id, target: t.id, lives: p.lives });
                pass();
            } else if (s.ask === "swap") {
                [t.lives, p.lives] = [p.lives, t.lives];
                ev.push({ type: "swapped", id: p.id, target: t.id, lives: p.lives, theirs: t.lives });
                pass();
            } else if (s.ask === "haunt") {
                s.haunts[p.id] = t.id;
                ev.push({ type: "haunted", id: p.id, target: t.id });
                pass();
            } else {
                ev.push({ type: "chose", id: p.id, target: t.id });
                pass(t.id, "chosen");
            }
            break;
        }
    }
    return { state: s, events: ev };
}
