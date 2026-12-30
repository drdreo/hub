import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { botAction } from "./bots.ts";
import { newState, RuleError, step, type Action, type State } from "./engine.ts";

const FILE = resolve(import.meta.dirname, "../../../gameserver/games/owe_drahn_2/testdata/golden.json");

/** Recorded games that the Go server replays. After a rule change: UPDATE_GOLDEN=1 nx test owe-drahn-2 */
function record() {
    let x = 42;
    const next = () => {
        x = (x * 48271) % 2147483647;
        return x / 2147483647;
    };
    return Array.from({ length: 8 }, (_, g) => {
        const log: object[] = [];
        let s: State = newState();
        const act = (a: Action) => {
            const r: number[] = [];
            const rng = () => (r.push(next()), r.at(-1)!);
            try {
                const out = step(s, a, rng);
                s = out.state;
                log.push({ a, r, e: out.events, s });
            } catch (e) {
                if (!(e instanceof RuleError)) throw e;
                log.push({ a, r, error: e.message });
            }
        };
        const n = g === 7 ? 11 : 2 + (g % 7);
        for (let i = 0; i < n; i++)
            act({ type: "join", id: `p${i}`, name: ` Player ${i} with a long name`, bot: i > 2 });
        act({ type: "roll", id: "p0" });
        for (let i = 0; i < n; i++) act({ type: "ready", id: `p${i}`, ready: true });
        for (let k = 0; s.phase === "playing"; k++) {
            if (k % 9 === 4) act({ type: "owe", id: s.turn! });
            if (k % 11 === 5) act({ type: "choose", id: s.turn!, target: "p1" });
            if (k === 14 && n > 3) act({ type: "leave", id: s.turn! });
            if (s.phase !== "playing") break;
            const a = botAction(s, s.turn!, next);
            act(
                a.type === "roll" && k % 3 === 0
                    ? { ...a, throw: { angle: next() * 4 - 2, power: next() * 2, spin: -next() } }
                    : a
            );
        }
        act({ type: "reset" });
        return log;
    });
}

it("matches the games the Go server is tested against", () => {
    const now = JSON.stringify(record());
    if (process.env.UPDATE_GOLDEN) writeFileSync(FILE, now + "\n");
    expect(now === readFileSync(FILE, "utf8").trim()).toBe(true);
});
