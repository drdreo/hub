import { describe, expect, it } from "vitest";
import { botAction } from "./bots.ts";
import { alive, MAX_PLAYERS, newState, step, type Action, type State } from "./engine.ts";

const die = (n: number) => () => (n - 0.5) / 6;
const run = (s: State, a: Action, n = 1) => step(s, a, die(n));
const table = (n = 3) => {
    let s = newState();
    for (let i = 0; i < n; i++) s = run(s, { type: "join", id: `p${i}`, name: `P${i}` }).state;
    for (let i = 0; i < n; i++) s = run(s, { type: "ready", id: `p${i}`, ready: true }).state;
    return s; // p0 starts
};
describe("owe drahn rules", () => {
    it("counts every face except 3", () => {
        let s = table();
        s = run(s, { type: "roll", id: "p0" }, 5).state;
        expect(s.total).toBe(5);
        s = run(s, { type: "roll", id: "p1" }, 3).state;
        expect(s.total).toBe(5);
        expect(s.turn).toBe("p2");
    });
    it("kills above 15 no matter how many lives are left, and 15 is safe", () => {
        let s: State = { ...table(), total: 10 };
        s = run(s, { type: "roll", id: "p0" }, 5).state;
        expect(s.total).toBe(15);
        const r = run(s, { type: "roll", id: "p1" }, 1);
        expect(r.state.players[1]!.lives).toBe(0);
        expect(r.state.total).toBe(0);
        expect(r.state.turn).toBe("p2");
        expect(r.events.map(e => e.type)).toEqual(["rolled", "died", "turn"]);
    });
    it("turning it down costs a life, needs 10+, and never the last life", () => {
        expect(() => run({ ...table(), total: 9 }, { type: "owe", id: "p0" })).toThrow();
        let s = run({ ...table(), total: 10 }, { type: "owe", id: "p0" }).state;
        expect([s.total, s.players[0]!.lives, s.choosing, s.turn]).toEqual([0, 5, true, "p0"]);
        s = run(s, { type: "choose", id: "p0", target: "p2" }).state;
        expect(s.turn).toBe("p2");
        const poor = { ...table(), total: 12 };
        poor.players[0]!.lives = 1;
        expect(() => run(poor, { type: "owe", id: "p0" })).toThrow();
    });
    it("rejects moves out of turn", () =>
        expect(() => run(table(), { type: "roll", id: "p1" })).toThrow());
    it("hands over when the current player leaves, and ends when one is left", () => {
        let s = run(table(), { type: "leave", id: "p0" }).state;
        expect(s.turn).toBe("p1");
        s = run(s, { type: "leave", id: "p1" }).state;
        expect([s.phase, s.winner]).toEqual(["over", "p2"]);
    });
    it("starts the next round straight away once everybody who is there is ready", () => {
        const say = (s: State, id: string) => run(s, { type: "ready", id, ready: true });
        let s = run({ ...table(), total: 15 }, { type: "roll", id: "p0" }).state;
        expect(() => say(s, "p0")).toThrow("already running");
        s = run({ ...s, total: 15 }, { type: "roll", id: "p1" }).state;
        expect([s.phase, s.players.map(p => p.ready)]).toEqual(["over", [false, false, false]]);
        s = run(s, { type: "connection", id: "p1", connected: false }).state;
        s = say(s, "p0").state;
        expect(s.phase).toBe("over");
        const r = say(s, "p2");
        expect(r.events.map(e => e.type)).toEqual(["readied", "started", "turn"]);
        expect(r.state).toMatchObject({ phase: "playing", round: 2, winner: null });
        expect(r.state.players.map(p => p.lives)).toEqual([6, 6, 6]);
    });
    it("seats a full house, turns the next one away, and still finds one survivor", () => {
        let s = newState();
        for (let i = 0; i < MAX_PLAYERS; i++)
            s = run(s, { type: "join", id: `p${i}`, name: `P${i}` }).state;
        expect(new Set(s.players.map(p => p.look)).size).toBe(30);
        expect(() => run(s, { type: "join", id: "late", name: "Late" })).toThrow("full");
        for (const p of s.players) s = run(s, { type: "ready", id: p.id, ready: true }).state;
        for (let n = 0; s.phase === "playing"; n++) {
            s = step(s, botAction(s, s.turn!, Math.random), Math.random).state;
            if (n > 20000) throw new Error("endless");
        }
        expect(alive(s)).toHaveLength(1);
    });
    it("bots always finish a round with one survivor", () => {
        for (let g = 0; g < 300; g++) {
            let s = table(2 + (g % 7)),
                n = 0;
            while (s.phase === "playing") {
                s = step(s, botAction(s, s.turn!, Math.random), Math.random).state;
                if (++n > 5000) throw new Error("endless");
            }
            expect(alive(s)).toHaveLength(1);
        }
    });
});
