/**
 * The numbers in findings.md. From apps/owe-drahn-2:
 *   node labs/regeln/sim/run.ts <core|choice|skill|a|b|c|dominance|killed> [rounds]
 */
import { player } from "../../../src/game/engine.ts";
import { houseBot } from "../bots.ts";
import { targets, throwTargets, type House, type HState } from "../rules.ts";
import { duel, master, measure, type Mind, type Report } from "./sim.ts";
import type { Opt } from "./solve.ts";

const argv = (globalThis as unknown as { process: { argv: string[] } }).process.argv,
    what = argv[2] ?? "core",
    R = Number(argv[3] ?? 20000);
const pc = (x: number) => (x * 100).toFixed(1);
const row = (name: string, r: Report) =>
    console.log(
        `${name.padEnd(26)} rolls ${r.rolls.toFixed(0)} (p90 ${r.p90}) min ${r.minutes.toFixed(
            1
        )} | choices ${pc(r.decisions)} comeback ${pc(r.comeback)} leader ${pc(r.leader)} (even ${pc(
            r.leaderEven
        )}) | first dead waits ${pc(r.watchFirst)} dull ${pc(r.dull)} lost ${r.lostLives.toFixed(
            1
        )} ghosts ${r.ghosts.toFixed(1)} | wins ${r.wins.map(pc).join("/")} | ${Object.entries(r.ev)
            .filter(([k]) => !/rolled|turn|asked|over/.test(k))
            .map(([k, v]) => `${k} ${v.toFixed(1)}`)
            .join(" ")}`
    );
const bot =
    (h: House): Mind =>
    (s, id, rng) =>
        houseBot(h, s, id, rng);
const strongest = (s: HState, id: string, pool: { id: string; lives: number }[]) => {
    const i = s.players.findIndex(p => p.id === id),
        n = s.players.length,
        line = s.players
            .map((_, k) => s.players[(i + 1 + k) % n]!)
            .filter(p => pool.some(q => q.id === p.id));
    return line.reduce((a, b) => (b.lives > a.lives ? b : a)).id;
};
/** The guesser: weighs the next player's nerve before cranking. */
const ghostly = (n: number, how: "judge" | "always" | "never"): Mind => {
    const core = master(n, {});
    return (s, id, rng) => {
        if (s.ask !== "ghost") return core(s, id, rng);
        const i = s.players.findIndex(p => p.id === id);
        let k = 1;
        while (!s.players[(i + k) % n]!.lives) k++;
        const v = s.players[(i + k) % n]!;
        const odds = (total: number) =>
            core({ ...s, ask: null, turn: v.id, total }, v.id, rng).type === "roll"
                ? [1, 2, 4, 5, 6].filter(d => total + d > 15).length
                : 0;
        const yes = how === "always" || (how === "judge" && odds(s.total + 1) >= odds(s.total));
        return { type: yes ? "crank" : "pass", id };
    };
};
const same = (h: House, n: number, m: Mind) => measure(h, n, R, () => m);

if (what === "core") for (const n of [2, 3, 4]) row(`core, masters, ${n}`, same({}, n, master(n, {})));
if (what === "core") for (const n of [3, 4, 6, 8]) row(`core, bots, ${n}`, same({}, n, bot({})));
if (what === "core")
    for (const lives of [3, 4]) row(`core, bots, 4, ${lives} lives`, same({ lives }, 4, bot({})));
if (what === "choice") {
    const m = master(4, {});
    const hand =
        (pick: "self" | "weakest" | "strongest" | "random"): Mind =>
        (s, id, rng) => {
            if (!s.choosing || pick === "self")
                return s.choosing ? { type: "roll", id } : m(s, id, rng);
            const o = targets(s, id).sort((a, b) => a.lives - b.lives);
            const t =
                pick === "weakest"
                    ? o[0]!
                    : pick === "strongest"
                      ? o.at(-1)!
                      : o[Math.floor(rng() * o.length)]!;
            return { type: "choose", id, target: t.id };
        };
    for (const p of ["self", "weakest", "strongest", "random"] as const)
        console.log(
            `hands over to ${p}, against three masters: wins ${pc(duel({}, 4, R * 3, hand(p), m))}`
        );
}
if (what === "skill") {
    const m = master(4, {});
    const at =
        (t: number): Mind =>
        (s, id) => ({
            type: !s.choosing && s.total >= t && player(s, id)!.lives > 1 ? "owe" : "roll",
            id
        });
    for (const t of [10, 11, 12, 13, 14, 99])
        console.log(
            `burns from ${t}: vs masters ${pc(
                duel({}, 4, R, at(t), m)
            )}, a master against three of these ${pc(duel({}, 4, R, m, at(t)))}`
        );
}
const three: [string, House, Opt | null][] = [
    ["a", { throwIt: "anyone" }, { throwIt: "anyone" }],
    ["b", { ghosts: true }, null],
    ["c", { push: "swap" }, { push: 10, prize: "swap" }]
];
for (const [id, h, o] of three)
    if (what === id) {
        for (const n of [2, 3, 4])
            row(`${id}, masters, ${n}`, same(h, n, o ? master(n, o) : ghostly(n, "judge")));
        for (const n of [4, 6]) row(`${id}, bots, ${n}`, same(h, n, bot(h)));
        row(`${id}, bots, 4, 4 lives`, same({ ...h, lives: 4 }, 4, bot({ ...h })));
    }
if (what === "dominance") {
    const A: House = { throwIt: "anyone" },
        a = master(4, A as Opt),
        core = master(4, {});
    const thrower =
        (from: number, who: "strongest" | "random" | "weakest"): Mind =>
        (s, id, rng) => {
            const t = throwTargets(A, s, id).sort((x, y) => x.lives - y.lives);
            if (!t.length || s.total < from) return s.choosing ? a(s, id, rng) : { type: "roll", id };
            const target =
                who === "strongest"
                    ? strongest(s, id, t)
                    : who === "weakest"
                      ? t[0]!.id
                      : t[Math.floor(rng() * t.length)]!.id;
            return { type: "throw", id, target };
        };
    for (const [k, m] of [
        ["never throws", core],
        ["always throws from 11", thrower(11, "strongest")],
        ["always throws from 12", thrower(12, "strongest")],
        ["always, at the weakest", thrower(12, "weakest")],
        ["always, at random", thrower(12, "random")],
        ["our bot", bot(A)]
    ] as const)
        console.log(
            `a ${k}: vs masters ${pc(duel(A, 4, R, m, a))}, vs bots ${pc(duel(A, 4, R, m, bot(A)))}`
        );
    const B: House = { ghosts: true };
    for (const k of ["always", "never", "judge"] as const)
        console.log(
            `b ${k} cranks: vs judges ${pc(duel(B, 4, R, ghostly(4, k), ghostly(4, "judge")))}`
        );
    const C: House = { push: "swap" },
        c = master(4, { push: 10, prize: "swap" });
    const pusher =
        (upTo: number, below = 7): Mind =>
        (s, id, rng) =>
            s.ask === "push"
                ? { type: s.total <= upTo && player(s, id)!.lives < below ? "roll" : "pass", id }
                : c(s, id, rng);
    for (const [k, m] of [
        ["never pushes", pusher(0)],
        ["always pushes at 10", pusher(10)],
        ["always pushes at 10 and 11", pusher(11)],
        ["always pushes", pusher(15)],
        ["always pushes on 1 life", pusher(15, 2)],
        ["our bot", bot(C)]
    ] as const)
        console.log(
            `c ${k}: vs masters ${pc(duel(C, 4, R, m, c))}, vs bots ${pc(duel(C, 4, R, m, bot(C)))}`
        );
}
if (what === "killed") {
    const list: [string, House, Opt | null][] = [
        ["steal", { push: "steal" }, { push: 10, prize: "steal" }],
        ["point", { push: "point" }, { push: 10, prize: "point" }],
        ["fifteen", { exact: true }, { exact: true }],
        ["up", { throwIt: "up" }, { throwIt: "up" }],
        ["haunt", { haunt: true }, null],
        ["inherit", { inherit: true }, null]
    ];
    const only = argv[4];
    for (const [k, h, o] of list)
        if (!only || only === k) row(k, same(h, 4, o ? master(4, o) : bot(h)));
}
