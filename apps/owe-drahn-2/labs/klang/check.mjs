#!/usr/bin/env node
/**
 * Listens with numbers, because the author has no ears.  node labs/klang/check.mjs [abc] [--pics]
 * Renders every moment of every take through an OfflineAudioContext in Chromium and checks what can be measured.
 * --pics also writes spectrogram sheets to shots/klang-spec-<take>.png. Needs the dev server on :4300 (--base to change).
 * Loudness is K-weighted over 200 ms (roughly LUFS). "phone" is the same without anything below 500 Hz, in mono.
 */
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";

const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: { pics: { type: "boolean" }, base: { type: "string", default: "http://localhost:4300" } }
});
const b = await chromium.launch({
    executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
    args: ["--no-sandbox"]
});
const p = await b.newPage({ viewport: { width: 1856, height: 980 } });
let bad = 0;
p.on("pageerror", e => (bad++, console.log("PAGE ERROR", e.message)));
p.on(
    "console",
    m => m.type() === "error" && !/404/.test(m.text()) && (bad++, console.log("CONSOLE", m.text()))
);
const say = (ok, text) => {
    if (!ok) bad++;
    console.log(ok ? "  ok   " : "  FAIL ", text);
};
/** How well a series climbs, -1..1 (rank correlation with its own order). */
const climbs = xs => {
    let c = 0,
        n = 0;
    for (let i = 0; i < xs.length; i++)
        for (let j = i + 1; j < xs.length; j++) ((c += Math.sign(xs[j] - xs[i])), n++);
    return c / n;
};
const f1 = xs => xs.map(x => Math.round(x * 10) / 10).join(" ");

for (const t of (positionals[0] ?? "abc").split("")) {
    console.log(`\n===== take ${t} =====`);
    await p.goto(`${v.base}/labs/klang/check.html`);
    // ---- every moment ------------------------------------------------------------------------------------------------
    const rows = await p.evaluate(
        async ([t, pics]) => {
            const B = await import("/labs/klang/bench.ts"),
                out = {};
            document.body.style.cssText =
                "margin:0;display:grid;grid-template-columns:repeat(4,460px);gap:4px";
            for (const m of Object.keys(B.MOMENTS)) {
                const s = await B.moment(t, m),
                    { env, ...x } = B.measure(s, 0.24, 4.4);
                out[m] = {
                    ...x,
                    snap: s.marks.find(k => k.kind === "snap")?.at,
                    slack: s.marks.find(k => k.kind === "slack")?.at
                };
                if (x.snap !== undefined || out[m].snap)
                    out[m].hush = B.quietest(s, out[m].snap - 0.6, out[m].snap, 0.08);
                // After the snap only, as a phone plays it: the worst moment has to be the worst there too.
                if (out[m].snap) out[m].hurt = B.measure(s, out[m].snap - 0.01, 4.4).phone;
                if (m === "owe") out[m].hush = B.quietest(s, out[m].slack, 4.3, 0.3);
                if (pics) document.body.append(B.picture(s, `${t} ${m}`));
            }
            return out;
        },
        [t, v.pics]
    );
    if (v.pics) await p.screenshot({ path: `shots/klang-spec-${t}.png`, fullPage: true });
    console.table(
        Object.fromEntries(
            Object.entries(rows).map(
                ([k, { peak, loud, phone, centroid, ends, pan, live, peakLive }]) => [
                    k,
                    { peak, loud, phone, centroid, ends, pan, live, peakLive }
                ]
            )
        )
    );
    const all = Object.values(rows),
        r = rows;
    say(
        all.every(x => x.peak < -1),
        `never clips: highest peak ${Math.max(...all.map(x => x.peak))} dBFS`
    );
    say(
        all.every(x => x.live <= (t === "b" ? 8 : 0)),
        `voices left over 4 s later: ${all.map(x => x.live).join(" ")}`
    );
    const main = ["roll6", "free", "myturn", "chosen", "owe", "bust6", "win"].map(m => r[m].phone);
    say(
        Math.max(...main) - Math.min(...main) < 13 && Math.min(...main) > -34,
        `on a phone the main moments lie between ${Math.min(...main)} and ${Math.max(...main)}`
    );
    const top = Math.max(...all.filter(x => x !== r.bust6).map(x => x.loud));
    say(
        r.bust6.loud >= top,
        `a bust with 6 lives (${r.bust6.loud}) is the loudest thing there is (next ${top})`
    );
    say(
        r.bust6.loud - r.bust1.loud >= 1.5 && r.bust6.mean > r.bust1.mean,
        `6 lives hit harder than 1: ${(r.bust6.loud - r.bust1.loud).toFixed(1)} dB peak, ${(r.bust6.mean - r.bust1.mean).toFixed(1)} dB overall`
    );
    say(
        r.bust6.hurt - r.bust1.hurt > 2 &&
            r.bust6.hurt >= Math.max(...all.filter(x => !x.snap).map(x => x.phone)) - 0.5,
        `on a phone too: 6 lives ${r.bust6.hurt}, 1 life ${r.bust1.hurt}, loudest other ${Math.max(...all.filter(x => !x.snap).map(x => x.phone))}`
    );
    say(r.bust6.hush < -45, `breath held before the bust: ${r.bust6.hush.toFixed(0)} dB`);
    say(r.owe.hush < -60, `silence after owe drahn: ${r.owe.hush.toFixed(0)} dB for 0.3 s`);
    say(
        r.win.loud >= r.lose.loud,
        `my win (${r.win.loud}) is not quieter than theirs (${r.lose.loud})`
    );

    // ---- the count ---------------------------------------------------------------------------------------------------
    const c = await p.evaluate(async t => {
        const B = await import("/labs/klang/bench.ts"),
            out = [];
        for (let n = 0; n <= 15; n++) {
            const s = await B.render(t, n, async () => {}, 5.4),
                m = B.measure(s, 0.6, 5.3),
                die = n < 2 ? 1 : 2,
                q =
                    n &&
                    (await B.render(
                        t,
                        n - die,
                        (k, w, c) => B.throwIt(k, w, c[0], B.roll(die, n - die)),
                        2.6
                    ));
            const land =
                q &&
                (q.marks.filter(k => (t === "a" ? k.kind === "pluck" : k.kind === "crowd")).at(-1)
                    ?.at ??
                    q.marks.findLast(k => k.kind === "hit").at);
            const steps = s.marks.filter(k => k.kind === "step").map(k => k.at),
                bar = s.marks.filter(
                    k => k.kind === "cell" && k.at >= steps[0] - 0.01 && k.at < steps[16] - 0.01
                ).length;
            const said = q && B.measure(q, land - 0.02, land + 0.45);
            out.push({
                n,
                said: said?.phone,
                hold: m.mean,
                bright: m.centroid,
                bar,
                pitch:
                    !q || t === "b"
                        ? 0
                        : t === "a"
                          ? B.pitchAt(q.l, land + 0.06, 150, 700)
                          : B.pitchAt(s.l, 2, 104.6 * 2 ** (n / 12), 163.5 * 2 ** (n / 12), 0.3),
                tempo: 60 / ((steps[17] - steps[1]) / 4)
            });
        }
        return out;
    }, t);
    const k = c.slice(1);
    console.log("  hold ", f1(k.map(x => x.hold)));
    console.log("  Hz   ", k.map(x => x.bright).join(" "));
    say(
        climbs(k.map(x => x.hold)) > 0.9,
        `standing still, the table gets louder with the count (${climbs(k.map(x => x.hold)).toFixed(2)})`
    );
    say(
        climbs(k.slice(1).map(x => x.bright)) > 0.75,
        `and brighter (${climbs(k.slice(1).map(x => x.bright)).toFixed(2)})`
    );
    say(
        climbs(k.map(x => x.said)) > 0.4,
        `the answer to a roll gets louder too, on a phone: ${f1(k.map(x => x.said))}`
    );
    if (t === "b") {
        say(
            k.every(x => x.bar === x.n),
            `filled steps in the bar: ${k.map(x => x.bar).join(" ")}`
        );
        say(climbs(k.map(x => x.tempo)) === 1, `tempo ${f1(k.map(x => x.tempo))}`);
    } else {
        const want = t === "a" ? 196 : 130.81,
            cents = k.map(x => 1200 * Math.log2(x.pitch / (want * 2 ** (x.n / 12)))),
            use = t === "c" ? cents.slice(3) : cents;
        console.log("  pitch", f1(k.map(x => x.pitch)));
        say(
            use.every(x => Math.abs(x) < 30),
            `one semitone per point, off by at most ${Math.max(...use.map(Math.abs)).toFixed(0)} cents`
        );
    }

    if (t === "c") {
        // Do the vowels sit where a mouth would put them? Tongue: 2-3 kHz against 0.6-1.2. Jaw: 0.6-1 kHz against 0.2-0.5.
        const vow = await p.evaluate(async () => {
            const B = await import("/labs/klang/bench.ts"),
                out = {};
            for (const x of ["u", "o", "a", "e", "i"]) {
                const s = await B.render(
                        "c",
                        0,
                        async (k, w, c) => void k.say(`${x}.6/0`, c[0], k.d.now(), {}),
                        1.2
                    ),
                    band = (p, lo, hi) =>
                        p
                            .slice(Math.round((lo * 4096) / 44100), Math.round((hi * 4096) / 44100))
                            .reduce((a, v) => a + v, 0),
                    q = B.spectrum(s.l, 0.55);
                out[x] = [
                    band(q, 1900, 3100) / band(q, 600, 1200),
                    band(q, 620, 1000) / band(q, 200, 480)
                ].map(v => 10 * Math.log10(v));
            }
            return out;
        });
        const all = Object.values(vow);
        say(
            Math.min(vow.i[0], vow.e[0]) > 8 && Math.max(vow.u[0], vow.o[0], vow.a[0]) < -5,
            `front vowels ring high (u o a e i): ${f1(all.map(x => x[0]))} dB`
        );
        say(
            all.every(x => x === vow.a || vow.a[1] - x[1] > 6),
            `"a" is the open one: ${f1(all.map(x => x[1]))} dB`
        );
    }

    // ---- the die -----------------------------------------------------------------------------------------------------
    const hits = await p.evaluate(async t => {
        const B = await import("/labs/klang/bench.ts"),
            out = {};
        for (const m of ["wood", "bone", "leather", "glass", "metal"]) {
            out[m] = [];
            for (const s of [0.1, 0.3, 0.5, 0.7, 1]) {
                const x = B.measure(
                    await B.render(
                        t,
                        0,
                        async k => void k.hit(s, m),
                        1.4,
                        k => (k.mode = "off")
                    ),
                    0.2,
                    1.3
                );
                out[m].push([x.loud, x.centroid, x.ends, x.phone]);
            }
        }
        return out;
    }, t);
    for (const [m, xs] of Object.entries(hits))
        say(
            climbs(xs.map(x => x[0])) === 1 && xs.at(-1)[1] >= xs[0][1] * 0.95,
            `${m.padEnd(8)} soft to hard ${f1(xs.map(x => x[0]))} dB, ${xs.map(x => x[1]).join(" ")} Hz, phone ${xs.at(-1)[3]}`
        );

    // ---- where, when, how often --------------------------------------------------------------------------------------
    const w = await p.evaluate(async t => {
        const B = await import("/labs/klang/bench.ts"),
            side = [];
        for (const i of [1, 3])
            side.push(
                B.measure(
                    await B.render(
                        t,
                        0,
                        async (k, w, c) => void k.turn(c[i], "next"),
                        1.4,
                        k => ((k.mode = "off"), (k.wake = () => {}))
                    ),
                    0.2,
                    0.9
                ).pan
            );
        const beat = [];
        if (t === "b")
            for (const n of [0, 5, 11]) {
                const s = await B.render(
                        t,
                        n,
                        async (k, w, c) => (await w(0.13 * n), B.throwIt(k, w, c[0], B.roll(2, n))),
                        3
                    ),
                    hit = s.marks.filter(k => k.kind === "hit").at(-1).at,
                    st = s.marks.filter(k => k.kind === "step");
                beat.push(Math.min(...st.map((k, i) => (i % 4 ? 9 : Math.abs(k.at - hit)))) * 1000);
            }
        const calls = [];
        await B.render(
            t,
            0,
            async (k, w, c) => {
                const real = k.polite.bind(k);
                k.polite = () => (calls.push(real()), calls.at(-1));
                for (let i = 0; i < 40; i++) (k.turn(c[0], "next"), await w(0.1));
            },
            4.4,
            k => (k.mode = "off")
        );
        // A long, hectic game: forty throws and everything else, on top of each other.
        const long = await B.render(
            t,
            0,
            async (k, w, c) => {
                for (let i = 0; i < 40; i++) {
                    const who = c[i % 4];
                    await B.throwIt(k, w, who, B.roll(1 + ((i * 5) % 6), k.n > 9 ? 9 : k.n));
                    if (i % 6 === 5) await w(k.owe(who, 12, 3));
                    if (i % 6 === 5) await w(k.choose(who, c[(i + 1) % 4]));
                    if (i % 13 === 12) await w(k.die(who, 1 + (i % 6), 3));
                    await w(k.turn(c[(i + 1) % 4], "next"));
                }
                await w(k.win(c[0]));
                k.set(0, "over");
                k.mode = "off";
            },
            100
        );
        const e = B.measure(long, 0.2, 99);
        return {
            side,
            beat,
            calls,
            long: { live: e.live, peakLive: e.peakLive, peak: e.peak, ends: e.ends }
        };
    }, t);
    say(
        w.side[0] < -1 && w.side[1] > 1,
        `left neighbour ${w.side[0]} dB, right neighbour ${w.side[1]} dB (right minus left)`
    );
    if (t === "b")
        say(
            w.beat.every(x => x < 4),
            `the die lands on the beat, off by ${f1(w.beat)} ms`
        );
    say(
        w.calls.at(-1) > 0.6 && w.calls.at(-1) < w.calls[0],
        `40th turn call at ${(20 * Math.log10(w.calls.at(-1) / w.calls[0])).toFixed(1)} dB of the first`
    );
    say(
        w.long.live === 0 && w.long.peakLive < 90 && w.long.peak < -1,
        `long game: ${JSON.stringify(w.long)}`
    );
}
console.log(bad ? `\n${bad} PROBLEMS` : "\nALL GOOD");
await b.close();
process.exit(bad ? 1 : 0);
