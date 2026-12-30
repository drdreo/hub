#!/usr/bin/env node
/**
 * Plays the game through the real buttons, the way a person would.
 *   node scripts/play.mjs <lab>                    one lab, headless and fast-forwarded, until someone wins
 *   node scripts/play.mjs <lab> --headed --slow    watch it in a real window
 *   node scripts/play.mjs --online 3 --max 400     three browsers at one online table (needs the Go server, runs in real time)
 *   options: --base http://localhost:4300  --take b  --fast 6  --max 55 (seconds)  --phone  --shots 5 (seconds between pictures)  --query "bots=5"
 * Buttons are found by data-act="ready|roll|owe|choose". Any HUD that carries those is playable.
 * Exits 1 on a page error or when no round finishes in time.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";

const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: {
        headed: { type: "boolean" },
        slow: { type: "boolean" },
        phone: { type: "boolean" },
        online: { type: "string" },
        base: { type: "string", default: "http://localhost:4300" },
        max: { type: "string", default: "55" },
        shots: { type: "string" },
        query: { type: "string", default: "" },
        take: { type: "string", default: "a" },
        fast: { type: "string", default: "6" }
    }
});
const lab = positionals[0];
const seats = v.online ? Number(v.online) : 1;
const url = v.online
    ? `${v.base}/?quick&room=${await freeTable()}`
    : `${v.base}/labs/${lab}/?v=${v.take}&fast=${v.headed ? 1 : v.fast}&${v.query}`;
/** Tables are named by two of our words. A random one is most likely empty. */
async function freeTable() {
    const words = readFileSync(new URL("../labs/drumherum/words.ts", import.meta.url), "utf8");
    const [a, b] = [...words.matchAll(/"([^"]{80,})"/g)].map(m => m[1].split(" "));
    const any = xs => xs.filter(w => /^[a-z]+$/i.test(w))[Math.floor(Math.random() * 15)];
    return `${any(a)}-${any(b)}`.toLowerCase();
}
const browser = await chromium.launch({
    headless: !v.headed,
    executablePath:
        process.env.CHROMIUM ?? (process.platform === "linux" ? "/usr/bin/chromium" : undefined),
    channel: process.platform === "linux" ? undefined : "chrome",
    slowMo: v.slow ? 250 : 0,
    args: [
        "--no-sandbox",
        "--autoplay-policy=no-user-gesture-required",
        ...(v.headed
            ? []
            : process.platform === "darwin"
              ? ["--use-angle=metal"]
              : [
                    "--enable-unsafe-swiftshader",
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--ignore-gpu-blocklist"
                ])
    ]
});
let bad = 0;
const pages = [];
for (let i = 0; i < seats; i++) {
    const ctx = await browser.newContext({
        viewport: v.phone ? { width: 390, height: 780 } : { width: 960, height: 600 },
        hasTouch: !!v.phone
    });
    const p = await ctx.newPage();
    p.on("pageerror", e => (bad++, console.log(`[${i}] PAGE ERROR`, e.message)));
    p.on(
        "console",
        m =>
            m.type() === "error" &&
            !/favicon|404/.test(m.text()) &&
            (bad++, console.log(`[${i}] console`, m.text().slice(0, 400)))
    );
    await p.goto(v.online ? `${url}&name=Robot${i + 1}` : url, { waitUntil: "domcontentloaded" });
    await p.waitForFunction(() => window.lab?.d ?? window.game, null, { timeout: 60000 });
    pages.push(p);
}
const read = p =>
    p.evaluate(() => {
        const d = window.lab?.d ?? window.game,
            s = d.view.value;
        const on = a =>
            [...document.querySelectorAll(`[data-act="${a}"]`)].some(
                b => !b.disabled && b.offsetParent !== null
            );
        return {
            ...s,
            me: d.me.value,
            on: { ready: on("ready"), roll: on("roll"), owe: on("owe"), choose: on("choose") }
        };
    });
const press = (p, a) =>
    p
        .locator(`[data-act="${a}"]:not([disabled])`)
        .first()
        .click({ timeout: 2000, force: true })
        .catch(e => console.log(`could not press ${a}:`, e.message.split("\n")[0]));
const t0 = Date.now(),
    count = { roll: 0, owe: 0, choose: 0 };
let last = "",
    shot = 0,
    winner = null,
    readied = new Set();
while (Date.now() - t0 < Number(v.max) * 1000 && !winner) {
    for (const [i, p] of pages.entries()) {
        const s = await read(p);
        const line = `${s.phase} total=${s.total} ${s.players
            .map(x => `${x.id === s.turn ? ">" : ""}${x.name}:${x.lives}`)
            .join(" ")}`;
        if (i === 0 && line !== last)
            console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s ${(last = line)}`);
        // `wins` too: fast-forwarded, the table can be back in the lobby before we look.
        const won = s.players.find(x => (s.phase === "over" ? x.id === s.winner : x.wins > 0));
        if (won) winner = won.name;
        if (
            s.phase === "lobby" &&
            s.on.ready &&
            s.players.length > 1 &&
            s.players.length >= seats &&
            !readied.has(i)
        ) {
            readied.add(i);
            await press(p, "ready");
        }
        if (s.phase === "playing" && s.turn === s.me && !s.busy) {
            const a =
                s.choosing && s.on.choose && Math.random() < 0.6
                    ? "choose"
                    : s.on.owe && s.total >= 12
                      ? "owe"
                      : s.on.roll
                        ? "roll"
                        : null;
            if (a) {
                count[a]++;
                await press(p, a);
            }
        }
    }
    if (v.shots && Date.now() - t0 > shot * Number(v.shots) * 1000) {
        mkdirSync("shots/play", { recursive: true });
        await pages[0].screenshot({
            path: `shots/play/${lab ?? "online"}-${String(shot++).padStart(2, "0")}.png`
        });
    }
    await new Promise(r => setTimeout(r, 50));
}
if (v.shots) await pages[0].screenshot({ path: `shots/play/${lab ?? "online"}-end.png` });
console.log(winner ? `WINNER ${winner}` : "NO WINNER IN TIME", count, `errors=${bad}`);
await browser.close();
process.exit(bad || !winner ? 1 : 0);
