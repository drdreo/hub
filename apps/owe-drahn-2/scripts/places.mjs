#!/usr/bin/env node
/**
 * The same moments of a game in every place, side by side, with what each place costs. Needs vite.
 *   node scripts/places.mjs [beisl,club] [--sizes small,phone,tall,desk] [--at start,mid,hot,choose,dead,won] [--low|--high]
 *        [--full] [--base http://localhost:4300]
 * Writes shots/places/<place>-<size>.png (--full: one file per moment). Phones get the phone quality, as in real life.
 * Prints build time, draw calls, triangles and textures, and exits 1 on a page error or when a phone would suffer.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";

const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: {
        sizes: { type: "string", default: "small,phone,tall,desk" },
        at: { type: "string", default: "start,mid,hot,dead,won" },
        base: { type: "string", default: process.env.BASE ?? "http://localhost:4300" },
        low: { type: "boolean" },
        high: { type: "boolean" },
        full: { type: "boolean" },
        bots: { type: "string", default: "4" }
    }
});
const PLACES = (positionals[0] ?? "beisl,bar,club,standl,riesenrad").split(",");
const SIZES = {
    small: [375, 667],
    tight: [360, 640],
    phone: [390, 844],
    tall: [360, 800],
    big: [412, 915],
    desk: [1440, 900]
};
/** Budget for the phone version of the whole scene, table, cup and players included. */
const MAX = { calls: 110, triangles: 160_000, textures: 45, build: 1500 };
const roll = (die, before, bust) =>
    `lab.fire({type:'rolled',id:'me',die:${die},before:${before},total:${before + die},counted:true,bust:${bust},seed:5,throw:{angle:.2,power:.7,spin:.4}})`;
/** pose, then events, then how long to let it run */
const MOMENTS = {
    start: ["{phase:'playing',turn:B[1],total:0}", "", 1200],
    mid: ["{phase:'playing',turn:'me',total:7}", "", 1500],
    hot: ["{phase:'playing',turn:'me',total:13}", "", 1500],
    peek: ["{phase:'playing',turn:'me',total:12}", roll(2, 12, false), 1700],
    choose: ["{phase:'playing',turn:'me',total:0,choosing:true}", "", 1500],
    dead: [
        "{phase:'playing',turn:B[2],total:14}",
        "lab.fire({type:'died',id:B[2],total:18,livesLost:3,alive:4})",
        560
    ],
    won: ["{phase:'over',turn:null,winner:B[1],total:0}", "", 1500]
};
const browser = await chromium.launch({
    executablePath:
        process.env.CHROMIUM ?? (process.platform === "linux" ? "/usr/bin/chromium" : undefined),
    channel: process.platform === "linux" ? undefined : "chrome",
    args:
        process.platform === "darwin"
            ? ["--use-angle=metal"]
            : [
                  "--no-sandbox",
                  "--enable-unsafe-swiftshader",
                  "--use-gl=angle",
                  "--use-angle=swiftshader"
              ]
});
mkdirSync("shots/places", { recursive: true });
let bad = 0;
async function one(place, size) {
    const [width, height] = SIZES[size],
        desk = size === "desk",
        tier = v.low ? "low" : v.high ? "high" : desk ? "high" : "low";
    const p = await browser.newPage({
        viewport: { width, height },
        hasTouch: !desk,
        isMobile: !desk,
        deviceScaleFactor: desk ? 1 : 2
    });
    const fail = m => (bad++, console.log(`FAIL ${place} ${size}: ${m}`));
    p.on("pageerror", e => fail(e.message));
    p.on("console", m => m.type() === "error" && fail(m.text().slice(0, 500)));
    await p.goto(
        `${v.base}/labs/stammtisch/?manual&idle&quick&seed=7&bots=${v.bots}&place=${place}&${tier}`
    );
    await p.waitForFunction(() => window.lab?.world?.place(), null, { timeout: 30_000 });
    const shots = [];
    for (const name of v.at.split(",")) {
        const [pose, events, ms] = MOMENTS[name];
        await p.evaluate(
            `(async()=>{const B=lab.room.room.state.players.map(p=>p.id);
             const s=lab.room.room.state.players;s.forEach((p,i)=>(p.lives=[4,6,3,5,1,2,6][i%7]));
             lab.pose(${pose});await new Promise(r=>setTimeout(r,60));await lab.step(400);
             // Not through the cloth of the lobby.
             for(let i=0;i<100&&lab.d.stage.covered;i++)await new Promise(r=>setTimeout(r,20));
             void (async()=>{${events}})();await lab.step(${ms});})()`
        );
        const png = await p.screenshot();
        if (v.full) writeFileSync(`shots/places/${place}-${size}-${name}.png`, png);
        shots.push({ name, png: png.toString("base64") });
    }
    const cost = await p.evaluate(() => {
        const { renderer: r, composer: c } = lab.d.stage;
        r.info.autoReset = false;
        r.info.reset();
        c.render(0.016);
        const out = {
            calls: r.info.render.calls,
            triangles: r.info.render.triangles,
            textures: r.info.memory.textures,
            build: Math.round(performance.getEntriesByName("place")[0]?.duration ?? 0)
        };
        r.info.autoReset = true;
        return out;
    });
    console.log(`${place} ${size} ${tier}: ${JSON.stringify(cost)}`);
    if (tier === "low")
        for (const [k, most] of Object.entries(MAX))
            if (cost[k] > most) fail(`${k} ${cost[k]}, at most ${most}`);
    await p.close();
    if (v.full) return;
    const w = desk ? 720 : 300,
        g = await browser.newPage({ viewport: { width: w * shots.length, height: 100 } });
    await g.setContent(
        `<body style="margin:0;display:flex;font:14px sans-serif">${shots
            .map(
                s =>
                    `<div style="position:relative"><img style="width:${w}px;display:block" src="data:image/png;base64,${s.png}"><b style="position:absolute;left:4px;bottom:4px;background:#000;color:#fff;padding:2px 6px">${s.name}</b></div>`
            )
            .join("")}`
    );
    writeFileSync(`shots/places/${place}-${size}.png`, await g.screenshot({ fullPage: true }));
    await g.close();
}
const jobs = PLACES.flatMap(p => v.sizes.split(",").map(s => [p, s]));
// Four at a time: more only wait for the graphics card.
await Promise.all(
    Array.from({ length: 4 }, async () => {
        for (let j; (j = jobs.shift());)
            await one(...j).catch(e => (bad++, console.log(`FAIL ${j.join(" ")}: ${e.message}`)));
    })
);
await browser.close();
process.exit(bad ? 1 : 0);
