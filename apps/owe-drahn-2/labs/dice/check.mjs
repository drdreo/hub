#!/usr/bin/env node
/**
 * Proof that no throw cheats or stalls:  node labs/dice/check.mjs [throws per take, default 1500]
 * Every throw must come to rest by itself, flat, on the face the server chose, inside the time the server waits,
 * without jumping, sinking or leaving the table, and must come out the same when it is computed twice.
 */
import * as S from "./sim.ts";
const N = Number(process.argv[2] ?? 1500),
    BUDGET = 3400;
const bustChance = t => [1, 2, 4, 5, 6].filter(d => t + d > 15).length / 6;
const AX = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1]
];
/** What each take adds around the physics, in ms. Keep in step with bone.ts, cup.ts and trumm.ts. */
const takes = {
    Bone: {
        plan: S.planBone,
        body: S.BONE,
        ms: (e, P, r) =>
            130 +
            S.showTime(P.path, S.boneRate(P, e.bust)) * 1000 +
            (e.die === 3 ? 540 : e.bust ? 620 : 170 + r * 420)
    },
    Becher: {
        plan: S.planCup,
        body: S.CUP,
        ms: (e, P, r) => {
            const b = S.cupBeats(r, P.path.end);
            return (
                b.shake +
                b.slam +
                b.breath +
                b.peek +
                (e.bust ? b.lift + 130 + 740 : b.lift * 0.75 + (e.die === 3 ? 570 : 210 + r * 260))
            );
        }
    },
    Trumm: {
        plan: S.planTrumm,
        body: S.TRUMM,
        ms: (e, P, r) => {
            const b = S.trummBeats(r);
            return (
                b.up +
                b.sky +
                S.showTime(P.path, S.trummRate(P, e.bust)) * 1000 +
                (e.die === 3 ? 610 : e.bust ? 460 : 230 + r * 240)
            );
        }
    }
};
let bad = 0;
for (const [name, T] of Object.entries(takes)) {
    const w = { tilt: 0, sink: 0, leap: 0, out: 0, land: 0, quick: [], tense: [] },
        fails = {};
    const must = (what, yes) => yes || (bad++, (fails[what] = (fails[what] ?? 0) + 1));
    for (let i = 0; i < N; i++) {
        const r = S.mulberry(i * 7919 + 13),
            die = 1 + (i % 6),
            before = [0, 3, 7, 9, 10, 11, 12, 13, 14, 15][Math.floor(i / 6) % 10];
        const e = {
            die,
            before,
            bust: die !== 3 && before + die > 15,
            seed: Math.floor(r() * 2 ** 31),
            // Corners of the range too, not just the middle.
            throw:
                i % 9
                    ? { angle: (r() - 0.5) * 2.4, power: r(), spin: r() * 2 - 1 }
                    : { angle: i % 2 ? 1.2 : -1.2, power: i % 4 > 1 ? 1 : 0, spin: i % 8 > 3 ? 1 : -1 }
        };
        const risk = bustChance(before),
            P = T.plan(e, risk),
            p = P.path,
            q = S.mul([...p.rows.slice(p.n * 7 + 3, p.n * 7 + 7)], P.label),
            up = S.turn(q, AX[S.FACES.indexOf(die)]);
        must("comes to rest", p.ok);
        must("right face", up[1] > 0.999);
        w.tilt = Math.max(w.tilt, (Math.acos(Math.min(1, up[1])) * 180) / Math.PI);
        const h = T.body.size / 2;
        for (let k = 0; k <= p.n; k++) {
            const o = k * 7;
            for (let c = 0; c < 8; c++) {
                const v = S.turn(
                    [...p.rows.slice(o + 3, o + 7)],
                    [c & 1 ? h : -h, c & 2 ? h : -h, c & 4 ? h : -h]
                );
                w.sink = Math.max(w.sink, -(p.rows[o + 1] + v[1]) / T.body.size);
                if (T.body.wall)
                    w.out = Math.max(
                        w.out,
                        (Math.hypot(p.rows[o] + v[0], p.rows[o + 2] + v[2]) - T.body.wall) / T.body.size
                    );
            }
            if (k)
                w.leap = Math.max(
                    w.leap,
                    Math.hypot(
                        p.rows[o] - p.rows[o - 7],
                        p.rows[o + 1] - p.rows[o - 6],
                        p.rows[o + 2] - p.rows[o - 5]
                    ) * S.HZ
                );
        }
        const x = p.rows[p.n * 7],
            z = p.rows[p.n * 7 + 2];
        if (name === "Trumm")
            must(
                e.bust ? "lands on the loser" : "stays off the players",
                e.bust ? Math.hypot(x, z - S.TRUMM_SEAT) < 1 : Math.hypot(x, z) < 2.6
            );
        else if (name === "Becher")
            must("slams down on the table", Math.hypot(...S.cupSpot(e.throw)) < 3.41);
        else w.land = Math.max(w.land, Math.hypot(x, z));
        const ms = T.ms(e, P, risk);
        must("inside the budget", ms <= BUDGET);
        (risk ? w.tense : w.quick).push(ms);
        if (i % 10 === 0) {
            const again = T.plan(e, risk);
            must(
                "same twice",
                again.path.rows.every((v, k) => v === p.rows[k]) &&
                    again.label.every((v, k) => v === P.label[k])
            );
        }
    }
    must("sinks less than 6 % of its size", w.sink < 0.06);
    must("stays inside the wall", w.out < 0.06);
    if (name === "Bone") must("ends where the rim does not hide it", w.land < 4.1);
    must("never jumps", w.leap < 60);
    const mid = a => (
        a.sort((x, y) => x - y),
        `${Math.round(a[0])}/${Math.round(a[a.length >> 1])}/${Math.round(a[a.length - 1])}`
    );
    console.log(
        `${name.padEnd(7)} ${N} throws | tilt at rest max ${w.tilt.toFixed(2)} deg | sinks ${(
            w.sink * 100
        ).toFixed(1)} % | through the wall ${(w.out * 100).toFixed(1)} % | ${
            name === "Bone" ? `farthest rest ${w.land.toFixed(2)} | ` : ""
        }ms min/median/max: safe ${mid(w.quick)}, risky ${mid(w.tense)} |`,
        Object.keys(fails).length ? fails : "ok"
    );
}
process.exit(bad ? 1 : 0);
