#!/usr/bin/env node
/**
 * Builds every lab into one static, playable gallery: dist-gallery/.
 *   node scripts/gallery.mjs            build, take thumbnails, check that each take boots
 *   node scripts/gallery.mjs --only plakat,base   leave out labs that are still being built
 *   node scripts/gallery.mjs --serve    and then serve it on http://0.0.0.0:8093
 */
import { execFileSync } from "node:child_process";
import {
    createReadStream,
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    statSync,
    writeFileSync
} from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright-core";
import sharp from "sharp";

const OUT = "dist-gallery";
const only = process.argv.includes("--only")
    ? process.argv[process.argv.indexOf("--only") + 1].split(",")
    : null;
// Section names and order in the gallery.
const NAMES = {
    stammtisch: "New: the table built from your keeps",
    dice: "The throw",
    stube: "Worlds you could sit in",
    plakat: "Worlds made of print",
    figuren: "Who sits at the table",
    turns: "Whose turn it is",
    drama: "Tension, owe drahn, death and glory",
    klang: "Sound and vibration",
    regeln: "House rules",
    drumherum: "Lobby, controls and heckling",
    base: "For comparison"
};
const ORDER = Object.keys(NAMES);
execFileSync("npx", ["vite", "build", "--mode", "labs", "--logLevel", "warn"], {
    stdio: "inherit",
    env: { ...process.env, LABS: only?.join(",") ?? "" }
});
const labs = readdirSync("labs")
    .filter(
        n =>
            (!only || only.includes(n)) &&
            existsSync(`labs/${n}/lab.json`) &&
            existsSync(`${OUT}/labs/${n}/index.html`)
    )
    .map(lab => ({
        lab,
        ...JSON.parse(readFileSync(`labs/${lab}/lab.json`, "utf8")),
        title: NAMES[lab] ?? lab
    }))
    .sort((a, b) => ORDER.indexOf(a.lab) - ORDER.indexOf(b.lab));
for (const l of labs) {
    const html = readFileSync(`${OUT}/labs/${l.lab}/index.html`, "utf8");
    for (const t of l.takes)
        writeFileSync(
            `${OUT}/labs/${l.lab}/${t.id}.html`,
            html.replace("<head>", `<head><script>window.__take=${JSON.stringify(t.id)}</script>`)
        );
}
// Goes straight into the script as a literal, without the outer brackets.
const json = JSON.stringify(labs).slice(1, -1).replace(/</g, "\\u003c");
writeFileSync(
    `${OUT}/index.html`,
    readFileSync("gallery/index.html", "utf8").replace("/*DATA*/", () => json)
);

const TYPES = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".webp": "image/webp",
    ".json": "application/json"
};
const server = createServer((q, r) => {
    let p = join(OUT, normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)));
    if (existsSync(p) && statSync(p).isDirectory()) p = join(p, "index.html");
    if (!existsSync(p)) return r.writeHead(404).end();
    r.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream" });
    createReadStream(p).pipe(r);
}).listen(8093, "0.0.0.0");
mkdirSync(`${OUT}/thumbs`, { recursive: true });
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
let bad = 0;
await Promise.all(
    [0, 1, 2, 3].map(async w => {
        const jobs = labs.flatMap(l => l.takes.map(t => ({ l, t }))).filter((_, i) => i % 4 === w);
        for (const { l, t } of jobs) {
            const p = await b.newPage({ viewport: { width: 640, height: 640 } });
            p.on("pageerror", e => (bad++, console.log(`${l.lab}/${t.id}`, e.message)));
            await p.goto(`http://localhost:8093/labs/${l.lab}/${t.id}.html?manual&idle&seed=7`);
            try {
                await p.waitForFunction(() => window.lab, null, { timeout: 30000 });
                await p.waitForTimeout(600);
                if (t.thumb !== "page")
                    await p.evaluate(`lab.pose(${t.pose ?? "{phase:'playing',turn:'me',total:12}"})`);
                await p.evaluate("lab.step(1800)");
            } catch (e) {
                if (t.thumb !== "page")
                    console.log(`${l.lab}/${t.id} has no lab hook:`, e.message.split("\n")[0]);
            }
            await sharp(await p.screenshot())
                .resize(480)
                .webp({ quality: 80 })
                .toFile(`${OUT}/thumbs/${l.lab}-${t.id}.webp`);
            await p.close();
        }
    })
);
await b.close();
console.log(
    `${labs.length} labs, ${labs.reduce((n, l) => n + l.takes.length, 0)} takes, errors=${bad}`
);
if (!process.argv.includes("--serve")) server.close();
