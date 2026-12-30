import { describe, expect, it } from "vitest";
import { alive, newState, step as coreStep, type State } from "../../src/game/engine.ts";
import { botAction } from "../../src/game/bots.ts";
import { houseBot } from "./bots.ts";
import {
    houseStep,
    targets,
    throwTargets,
    up,
    type HAction,
    type House,
    type HState
} from "./rules.ts";
import { duel, master, rngOf } from "./sim/sim.ts";
import { solve } from "./sim/solve.ts";
import { TAKES } from "./takes.ts";

const die = (n: number) => () => (n - 0.5) / 6;
/** A table in the middle of a round with p0 on turn. */
const table = (h: House, lives: number[], total: number): HState => {
    let s = up(newState());
    lives.forEach(
        (_, i) => (s = houseStep(h, s, { type: "join", id: `p${i}`, name: `P${i}` }, die(1)).state)
    );
    lives.forEach(
        (_, i) => (s = houseStep(h, s, { type: "ready", id: `p${i}`, ready: true }, die(1)).state)
    );
    return { ...s, total, players: s.players.map((p, i) => ({ ...p, lives: lives[i]! })) };
};
const run = (h: House, s: HState, a: HAction, n = 1) => houseStep(h, s, a, die(n));
const lives = (s: State) => s.players.map(p => p.lives);

describe("with every house rule off", () => {
    it("is the core game, event for event", () => {
        for (let g = 0; g < 200; g++) {
            const n = 2 + (g % 7),
                a = rngOf(g),
                b = rngOf(g),
                think = rngOf(g + 1000);
            let x = newState(),
                y = up(newState());
            const both = (act: HAction) => {
                const c = coreStep(x, act as never, a),
                    h = houseStep({}, y, act, b);
                expect(h.events).toEqual(c.events);
                expect(h.state).toMatchObject(c.state);
                x = c.state;
                y = h.state;
            };
            for (let i = 0; i < n; i++) both({ type: "join", id: `p${i}`, name: `P${i}`, bot: i > 0 });
            both({ type: "ready", id: "p0", ready: true });
            for (let k = 0; x.phase === "playing"; k++)
                both(k === 20 && n > 3 ? { type: "leave", id: x.turn! } : botAction(x, x.turn!, think));
        }
    });
});

describe("a: throw it on", () => {
    const h = TAKES.a!.house;
    it("costs a life, keeps the count and gives the turn to the target", () => {
        const r = run(h, table(h, [6, 6, 6], 13), { type: "throw", id: "p0", target: "p2" });
        expect([r.state.total, r.state.turn, r.state.choosing, lives(r.state)]).toEqual([
            13,
            "p2",
            false,
            [5, 6, 6]
        ]);
        expect(run(h, r.state, { type: "throw", id: "p2", target: "p0" }).state.turn).toBe("p0");
    });
    it("needs 10 and a spare life, and not the dead or yourself", () => {
        for (const [l, c, target] of [
            [[6, 6, 6], 9, "p1"],
            [[1, 6, 6], 13, "p1"],
            [[6, 0, 6], 13, "p1"],
            [[6, 6, 6], 13, "p0"]
        ] as const)
            expect(() => run(h, table(h, [...l], c), { type: "throw", id: "p0", target })).toThrow();
        expect(() =>
            run({}, table({}, [6, 6], 13), { type: "throw", id: "p0", target: "p1" })
        ).toThrow();
        const owed = run(h, table(h, [6, 6], 13), { type: "owe", id: "p0" }).state;
        expect(throwTargets(h, owed, "p0")).toEqual([]);
    });
});

describe("b: the dead keep cranking", () => {
    const h = TAKES.b!.house;
    it("gives a ghost its turn from 10 up, and only then", () => {
        const low = run(h, table(h, [6, 0, 6], 4), { type: "roll", id: "p0" }, 5).state;
        expect([low.total, low.turn, low.ask]).toEqual([9, "p2", null]);
        const s = run(h, table(h, [6, 0, 6], 6), { type: "roll", id: "p0" }, 5).state;
        expect([s.total, s.turn, s.ask]).toEqual([11, "p1", "ghost"]);
        expect(() => run(h, s, { type: "roll", id: "p1" })).toThrow();
        const c = run(h, s, { type: "crank", id: "p1" }).state;
        expect([c.total, c.turn, c.ask]).toEqual([12, "p2", null]);
        expect(run(h, s, { type: "pass", id: "p1" }).state.total).toBe(11);
    });
    it("brings the ghost back when the next player dies, once per round", () => {
        let s = run(h, table(h, [6, 0, 6, 6], 6), { type: "roll", id: "p0" }, 5).state;
        s = run(h, s, { type: "crank", id: "p1" }).state;
        const r = run(h, s, { type: "roll", id: "p2" }, 6);
        expect(r.events.map(e => e.type)).toEqual(["rolled", "died", "returned", "turn"]);
        expect([lives(r.state), r.state.turn]).toEqual([[6, 1, 0, 6], "p3"]);
        const again = { ...r.state, turn: "p0", total: 6 };
        again.players = again.players.map(p => (p.id === "p1" ? { ...p, lives: 0 } : p));
        // p1 used up its return, so the turn goes on to the other ghost.
        expect(run(h, again, { type: "roll", id: "p0" }, 5).state.turn).toBe("p2");
    });
    it("does not bring it back when the next player turns it down", () => {
        let s = run(h, table(h, [6, 0, 6, 6], 6), { type: "roll", id: "p0" }, 5).state;
        s = run(h, s, { type: "pass", id: "p1" }).state;
        s = run(h, s, { type: "owe", id: "p2" }).state;
        expect(s.lurk).toEqual([]);
        expect(lives(s)).toEqual([6, 0, 5, 6]);
    });
    it("keeps two players going when the ghost returns, instead of ending the round", () => {
        let s = run(h, table(h, [3, 0, 2], 6), { type: "roll", id: "p0" }, 5).state;
        s = run(h, s, { type: "crank", id: "p1" }).state;
        s = run(h, s, { type: "roll", id: "p2" }, 6).state;
        expect([s.phase, lives(s)]).toEqual(["playing", [3, 1, 0]]);
    });
    it("lets a ghost lurk at 15, and survives a dropped connection", () => {
        let s = run(h, table(h, [6, 0, 6, 6], 10), { type: "roll", id: "p0" }, 5).state;
        expect([s.turn, s.lurk]).toEqual(["p2", ["p1"]]);
        s = run(h, s, { type: "connection", id: "p3", connected: false }).state;
        expect(lives(run(h, s, { type: "roll", id: "p2" }, 6).state)).toEqual([6, 1, 0, 6]);
    });
});

describe("c: push and swap", () => {
    const h = TAKES.c!.house;
    it("offers a second roll from 10 up, only to someone with something to gain", () => {
        const s = run(h, table(h, [2, 6, 4], 6), { type: "roll", id: "p0" }, 5).state;
        expect([s.turn, s.ask, s.total]).toEqual(["p0", "push", 11]);
        expect(run(h, s, { type: "pass", id: "p0" }).state.turn).toBe("p1");
        expect(run(h, table(h, [2, 6, 4], 4), { type: "roll", id: "p0" }, 5).state.turn).toBe("p1");
        expect(run(h, table(h, [6, 6, 4], 6), { type: "roll", id: "p0" }, 5).state.turn).toBe("p1");
        expect(() => run(h, s, { type: "owe", id: "p0" })).toThrow();
    });
    it("swaps lives after surviving, only with someone who has more", () => {
        let s = run(h, table(h, [2, 6, 1], 6), { type: "roll", id: "p0" }, 5).state;
        s = run(h, s, { type: "roll", id: "p0" }, 3).state;
        expect([s.ask, s.total, targets(s, "p0").map(p => p.id)]).toEqual(["swap", 11, ["p1"]]);
        expect(() => run(h, s, { type: "roll", id: "p0" })).toThrow();
        s = run(h, s, { type: "choose", id: "p0", target: "p1" }).state;
        expect([lives(s), s.turn, s.ask]).toEqual([[6, 2, 1], "p1", null]);
    });
    it("kills when the second roll goes over", () => {
        let s = run(h, table(h, [2, 6, 4], 6), { type: "roll", id: "p0" }, 5).state;
        s = run(h, s, { type: "roll", id: "p0" }, 6).state;
        expect([lives(s), s.total, s.turn, s.ask]).toEqual([[0, 6, 4], 0, "p1", null]);
    });
});

describe("every rule, killed ones included", () => {
    for (const [id, { house }] of Object.entries(TAKES))
        it(`${id}: bots only make legal moves, someone always wins, and leaving never jams the table`, () => {
            const rng = rngOf(7);
            for (let g = 0; g < 250; g++) {
                let s = up(newState());
                const n = 2 + (g % 7);
                for (let i = 0; i < n; i++)
                    s = houseStep(
                        house,
                        s,
                        { type: "join", id: `p${i}`, name: "x", bot: i > 0 },
                        rng
                    ).state;
                s = houseStep(house, s, { type: "ready", id: "p0", ready: true }, rng).state;
                for (let k = 0; s.phase === "playing"; k++) {
                    if (k > 5000) throw new Error("endless");
                    const a =
                        k === 25 + g
                            ? { type: "leave" as const, id: s.turn! }
                            : houseBot(house, s, s.turn!, rng);
                    s = houseStep(house, s, a, rng).state;
                    expect(s.total).toBeLessThanOrEqual(15);
                    expect(s.phase !== "playing" || s.players.some(p => p.id === s.turn)).toBe(true);
                    expect(
                        s.phase !== "playing" ||
                            s.ask === "ghost" ||
                            s.ask === "haunt" ||
                            s.ask === "inherit" ||
                            s.players.find(p => p.id === s.turn)!.lives > 0
                    ).toBe(true);
                }
                expect(alive(s)).toHaveLength(1);
            }
        });
});

describe("the solver", () => {
    it("agrees with the real rules when its own policy plays them", () => {
        for (const [h, o] of [
            [{}, {}],
            [{ throwIt: "anyone" }, { throwIt: "anyone" }],
            [{ push: "swap" }, { push: 10, prize: "swap" }]
        ] as const) {
            const start = [5, 2, 3],
                want = solve(3, o).V(start, 9)[0]!,
                m = master(3, o),
                rng = rngOf(11);
            let won = 0;
            const N = 12000;
            for (let g = 0; g < N; g++) {
                let s: HState = table(h, start, 9);
                while (s.phase === "playing") s = houseStep(h, s, m(s, s.turn!, rng), rng).state;
                won += +(s.winner === "p0");
            }
            expect(Math.abs(won / N - want)).toBeLessThan(0.016);
        }
    });
    it("finds nothing to gain by leaving its own policy", () => {
        const m = master(3, {});
        const late = (s: HState, id: string, rng: () => number): HAction => {
            const a = m(s, id, rng);
            return a.type === "owe" && s.total < 13 ? { type: "roll", id } : a;
        };
        expect(duel({}, 3, 12000, late, m)).toBeLessThan(0.32);
    });
});
