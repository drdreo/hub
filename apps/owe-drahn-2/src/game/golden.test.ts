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
    /** `b` is what the bot saw and chose: the Go bot has to think the same. */
    const table = () => {
        const log: object[] = [];
        let s: State = newState();
        const bot = () => {
            const r: number[] = [];
            const a = botAction(s, s.turn!, () => (r.push(next()), r.at(-1)!));
            log.push({ b: a, r });
            return a;
        };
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
        return { log, act, bot, state: () => s };
    };
    const games = Array.from({ length: 8 }, (_, g) => {
        const { log, act, bot, state } = table();
        const n = g === 7 ? 11 : 2 + (g % 7);
        for (let i = 0; i < n; i++)
            act({ type: "join", id: `p${i}`, name: ` Player ${i} with a long name`, bot: i > 2 });
        act({ type: "roll", id: "p0" });
        for (let i = 0; i < n; i++) act({ type: "ready", id: `p${i}`, ready: true });
        for (let k = 0; state().phase === "playing"; k++) {
            if (k % 9 === 4) act({ type: "owe", id: state().turn! });
            if (k % 11 === 5) act({ type: "choose", id: state().turn!, target: "p1" });
            if (k === 14 && n > 3) act({ type: "leave", id: state().turn! });
            if (state().phase !== "playing") break;
            const a = bot();
            act(
                a.type === "roll" && k % 3 === 0
                    ? { ...a, throw: { angle: next() * 4 - 2, power: next() * 2, spin: -next() } }
                    : a
            );
        }
        act({ type: "reset" });
        return log;
    });

    const names = table();
    [
        "\u{1F3B2}".repeat(20),
        "\uFEFF\u00A0 Resi \uFEFF",
        "\u0085Sepp\u0085",
        "Zw\u00F6lf B\u00FCcher \u{1F37A}\u{1F37A}\u{1F37A}\u{1F37A}",
        " \t\n"
    ].forEach((name, i) => names.act({ type: "join", id: `p${i}`, name }));

    // Everybody gets the face they ask for, unless it is taken or there is no such face.
    const faces = table();
    [3, 3, 0, 1, -1, 30, undefined].forEach((look, i) =>
        faces.act({ type: "join", id: `p${i}`, name: `p${i}`, look })
    );

    // A round that starts because a bot sits down, and one that starts because the last one not ready leaves.
    const joined = table();
    joined.act({ type: "join", id: "p0", name: "Resi" });
    joined.act({ type: "ready", id: "p0", ready: true });
    joined.act({ type: "join", id: "b0", name: "Sepp", bot: true });
    const left = table();
    for (const id of ["p0", "p1", "p2"]) left.act({ type: "join", id, name: id });
    left.act({ type: "ready", id: "p0", ready: true });
    left.act({ type: "ready", id: "p1", ready: true });
    left.act({ type: "leave", id: "p2" });
    // Bots alone wait.
    const bots = table();
    for (const id of ["b0", "b1"]) bots.act({ type: "join", id, name: id, bot: true });

    return [...games, names.log, faces.log, joined.log, left.log, bots.log];
}

it("matches the games the Go server is tested against", () => {
    const now = JSON.stringify(record());
    if (process.env.UPDATE_GOLDEN) writeFileSync(FILE, now + "\n");
    expect(now === readFileSync(FILE, "utf8").trim()).toBe(true);
});
