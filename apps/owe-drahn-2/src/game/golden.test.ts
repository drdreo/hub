import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { botAction } from "./bots.ts";
import { canOwe, newState, RuleError, step, type Action, type State } from "./engine.ts";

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

    /** People at a table who are all ready, so the round runs. */
    const round = (...ids: string[]) => {
        const t = table(),
            ready = () => ids.forEach(id => t.act({ type: "ready", id, ready: true }));
        ids.forEach(id => t.act({ type: "join", id, name: id }));
        ready();
        /** Roll or do as the bot says until this is true. */
        const until = (done: (s: State) => boolean, safe = false) => {
            for (let k = 0; !done(t.state()); k++) {
                if (k > 2000) throw new Error("this never happens");
                t.act(safe ? { type: "roll", id: t.state().turn! } : t.bot());
            }
        };
        return { ...t, ready, until };
    };
    const canTurnDown = (s: State) => canOwe(s, s.turn!);

    // Two rounds: lives come back, wins and rounds add up. Nobody sits down or changes their mind in between.
    const again = round("p0", "p1", "p2");
    for (let i = 0; i < 2; i++) {
        again.act({ type: "ready", id: "p0", ready: false });
        again.act({ type: "join", id: "late", name: "Late" });
        again.act({ type: "stake", id: "p0" });
        again.until(s => s.phase === "over");
        again.act({ type: "join", id: "late", name: "Late" });
        again.act({ type: "ready", id: "p0", ready: true });
        again.act({ type: "reset" });
        if (i === 0) again.ready();
    }

    // The dead cannot be chosen, only the one who turned it down chooses, and nobody plays after their death.
    const dead = round("p0", "p1", "p2", "p3");
    dead.until(s => s.players.some(p => !p.lives), true);
    const ghost = dead.state().players.find(p => !p.lives)!.id;
    dead.until(canTurnDown, true);
    const chooser = dead.state().turn!,
        other = dead.state().players.find(p => p.lives && p.id !== chooser)!.id;
    dead.act({ type: "owe", id: chooser });
    dead.act({ type: "choose", id: chooser, target: ghost });
    dead.act({ type: "choose", id: other, target: chooser });
    dead.act({ type: "roll", id: ghost });
    dead.act({ type: "leave", id: ghost });
    dead.act({ type: "choose", id: chooser, target: other });

    // Leaving when it is somebody else's turn changes nothing for them. Leaving while choosing passes a plain turn on.
    const walked = round("p0", "p1", "p2", "p3");
    walked.until(canTurnDown, true);
    walked.act({
        type: "leave",
        id: walked.state().players.find(p => p.lives && p.id !== walked.state().turn)!.id
    });
    walked.act({ type: "owe", id: walked.state().turn! });
    walked.act({ type: "leave", id: walked.state().turn! });
    walked.act({ type: "leave", id: walked.state().turn! });

    // A lost line changes nothing but the mark.
    const line = round("p0", "p1");
    line.act({ type: "connection", id: "p0", connected: false });
    line.act({ type: "roll", id: line.state().turn! });
    line.act({ type: "connection", id: "p0", connected: true });
    line.act({ type: "connection", id: "nobody", connected: true });

    // Thirty seats and not one more.
    const full = table();
    for (let i = 0; i <= 30; i++) full.act({ type: "join", id: `p${i}`, name: `p${i}` });

    // Ready can be taken back. A new stake takes it back for everybody else, except for bots, who play for anything.
    const lobby = table();
    for (const id of ["p0", "p1", "p2", "p3"]) lobby.act({ type: "join", id, name: id });
    lobby.act({ type: "join", id: "b0", name: "Sepp", bot: true });
    lobby.act({ type: "ready", id: "p0", ready: true });
    lobby.act({ type: "ready", id: "p0", ready: false });
    for (const id of ["p0", "p1", "p2"]) lobby.act({ type: "ready", id, ready: true });
    lobby.act({ type: "stake", id: "p1" });
    lobby.act({ type: "stake", id: "nobody" });
    lobby.act({ type: "ready", id: "p3", ready: true });
    lobby.act({ type: "ready", id: "p0", ready: true });
    lobby.act({ type: "ready", id: "p2", ready: true });

    const lobbies = [names, faces, joined, left, bots],
        special = [again, dead, walked, line, full, lobby];
    return [...games, ...[...lobbies, ...special].map(t => t.log)];
}

it("matches the games the Go server is tested against", () => {
    const now = JSON.stringify(record());
    if (process.env.UPDATE_GOLDEN) writeFileSync(FILE, now + "\n");
    expect(now === readFileSync(FILE, "utf8").trim()).toBe(true);
});
