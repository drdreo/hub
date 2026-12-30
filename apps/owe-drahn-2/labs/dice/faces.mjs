#!/usr/bin/env node
/** One sheet with all six faces landing, thrown from every seat in turn:  node labs/dice/faces.mjs <a|b|c> [count] [--phone] */
import { writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
const [take = "a", before = "4"] = process.argv.slice(2).filter(x => !x.startsWith("--")),
    phone = process.argv.includes("--phone");
const b = await chromium.launch({
    executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
    args: [
        "--no-sandbox",
        "--enable-unsafe-swiftshader",
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--ignore-gpu-blocklist"
    ]
});
const p = await b.newPage({
    viewport: phone ? { width: 390, height: 780 } : { width: 960, height: 600 }
});
p.on("pageerror", e => console.log("PAGE ERROR", e.message));
p.setDefaultTimeout(180000);
await p.goto(`http://localhost:4300/labs/dice/?manual&idle&seed=7&v=${take}${phone ? "&low" : ""}`);
await p.waitForFunction(() => window.lab);
await p.waitForTimeout(400);
const shots = [];
for (let die = 1; die <= 6; die++) {
    const who = await p.evaluate(
        async ([die, before]) => {
            lab.pose({ phase: "playing", turn: "me", total: before });
            await lab.step(300);
            const pl = lab.d.view.value.players,
                q = pl[(die - 1) % pl.length],
                total = die === 3 ? before : before + die;
            if (q.id !== "me") void lab.fire({ type: "turn", id: q.id, from: "me", why: "next" });
            await lab.step(450);
            // As in a real game: nobody grabs the die while the table is busy.
            lab.d.view.value = { ...lab.d.view.value, busy: true, lastDie: null };
            void lab.fire({
                type: "rolled",
                id: q.id,
                die,
                before,
                total,
                counted: die !== 3,
                bust: total > 15,
                seed: 100 + die,
                throw: { angle: (die - 3.5) * 0.25, power: die / 7, spin: 0.5 }
            });
            await lab.step(650);
            return q.name;
        },
        [die, Number(before)]
    );
    shots.push([`${who} throws, 650 ms`, (await p.screenshot()).toString("base64")]);
    await p.evaluate(async () => {
        for (let i = 0; i < 400 && lab.d.view.value.lastDie === null; i++) await lab.step(17);
        await lab.step(120);
    });
    shots.push([`must be a ${die}`, (await p.screenshot()).toString("base64")]);
    await p.evaluate(() => lab.step(900));
}
const cols = phone ? 6 : 4,
    g = await b.newPage({ viewport: { width: phone ? 1500 : 1600, height: 100 } });
await g.setContent(
    `<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},1fr);font:14px sans-serif">${shots
        .map(
            ([n, s]) =>
                `<div style="position:relative"><img style="width:100%;display:block" src="data:image/png;base64,${s}"><b style="position:absolute;left:4px;bottom:4px;background:#000;color:#fff;padding:2px 6px">${n}</b></div>`
        )
        .join("")}`
);
const out = `shots/dice-faces-${take}-${before}${phone ? "-phone" : ""}.png`;
writeFileSync(out, await g.screenshot({ fullPage: true }));
console.log(out);
await b.close();
