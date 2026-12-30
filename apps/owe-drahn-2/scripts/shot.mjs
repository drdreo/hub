#!/usr/bin/env node
/**
 * Frame-exact contact sheet of a lab moment, so you can judge motion without a GPU or a live eye.
 *   node scripts/shot.mjs <lab> --at 0,200,400,800 --do "lab.fire({type:'rolled',...})" [--pose "{...}"] [--phone] [--take b] [--out name] [--query "bots=5"]
 * Time is counted in ms after --do runs. Writes shots/<out>.png (a grid) and prints page errors.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";
const {
    values: v,
    positionals: [lab]
} = parseArgs({
    allowPositionals: true,
    options: {
        at: { type: "string", default: "0,300,600,900" },
        do: { type: "string", default: "" },
        pose: { type: "string", default: "" },
        phone: { type: "boolean" },
        port: { type: "string", default: "4300" },
        out: { type: "string" },
        take: { type: "string", default: "a" },
        query: { type: "string", default: "" },
        warm: { type: "string", default: "600" },
        full: { type: "boolean" }
    }
});
const [w, h] = v.phone ? [390, 780] : [960, 600];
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
const p = await b.newPage({ viewport: { width: w, height: h } });
p.on("pageerror", e => console.log("PAGE ERROR", e.message));
p.on("console", m => m.type() === "error" && console.log("CONSOLE", m.text().slice(0, 600)));
await p.goto(`http://localhost:${v.port}/labs/${lab}/?manual&idle&seed=7&v=${v.take}&${v.query}`);
await p.waitForFunction(() => window.lab, null, { timeout: 60000 });
await p.waitForTimeout(500);
if (v.pose) await p.evaluate(`lab.pose(${v.pose})`);
await p.evaluate(`lab.step(${v.warm})`);
if (v.do) await p.evaluate(`void (async()=>{${v.do}})()`);
let t = 0;
const shots = [];
for (const at of v.at.split(",").map(Number)) {
    await p.evaluate(`lab.step(${Math.max(16, at - t)})`);
    t = at;
    shots.push({ at, png: (await p.screenshot()).toString("base64") });
}
const cols = v.phone ? Math.min(5, shots.length) : Math.min(v.full ? 1 : 3, shots.length),
    cw = v.full ? w : v.phone ? 300 : 480;
const g = await b.newPage({ viewport: { width: cols * cw, height: 100 } });
await g.setContent(
    `<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${cw}px);font:14px sans-serif">${shots
        .map(
            s =>
                `<div style="position:relative"><img style="width:100%;display:block" src="data:image/png;base64,${s.png}"><b style="position:absolute;left:4px;bottom:4px;background:#000;color:#fff;padding:2px 6px">${s.at} ms</b></div>`
        )
        .join("")}`
);
mkdirSync("shots", { recursive: true });
const out = `shots/${v.out ?? lab}.png`;
writeFileSync(out, await g.screenshot({ fullPage: true }));
console.log(out);
await b.close();
