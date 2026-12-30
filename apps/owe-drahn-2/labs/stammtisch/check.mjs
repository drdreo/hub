#!/usr/bin/env node
/**
 * The phone layout of the tavern table, by touch: what is in reach, what is pulled up, and when it leaves again.
 *   node labs/stammtisch/check.mjs   from apps/owe-drahn-2 (BASE, default http://localhost:4300), exits 1 on any problem
 */
import { chromium } from "playwright-core";

const base = process.env.BASE ?? "http://localhost:4300";
const browser = await chromium.launch({
    executablePath:
        process.env.CHROMIUM ?? (process.platform === "linux" ? "/usr/bin/chromium" : undefined),
    channel: process.platform === "linux" ? undefined : "chrome",
    args: ["--no-sandbox", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader"]
});
let bad = 0;
const check = async (w, h) => {
    const ok = (yes, what) => {
        console.log(yes ? "  ok  " : "  FAIL", `${w}x${h}`, what);
        if (!yes) bad++;
    };
    const p = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: true });
    p.on("pageerror", e => ok(false, `page error ${e.message}`));
    p.on("console", m => m.type() === "error" && ok(false, `console ${m.text().slice(0, 300)}`));
    await p.goto(`${base}/labs/stammtisch/?idle&quick&seed=7`);
    await p.waitForFunction(() => window.lab);
    const set = more =>
        p.evaluate(more => {
            const s = lab.room.room.state;
            Object.assign(s, { phase: "playing", choosing: false, total: 4 }, more);
            lab.d.receive({ t: "welcome", you: "me", state: structuredClone(s) });
        }, more);
    const bots = await p.evaluate(() =>
        lab.room.room.state.players.filter(x => x.id !== "me").map(x => ({ id: x.id, name: x.name }))
    );
    const sheet = p.locator("#zs-body"),
        tab = n => p.locator(".zs-tabs button", { hasText: n }),
        tag = n => p.locator(".zs-tag", { hasText: n });
    await set({ turn: bots[0].id });
    await p.waitForTimeout(500);
    ok(await sheet.isHidden(), "nothing is pulled up to begin with");
    const top = (await p.locator(".zs-panel").boundingBox()).y;
    ok(top / h > 0.68, `the table gets ${Math.round((top / h) * 100)}% of the screen`);
    const small = await p.evaluate(() =>
        [...document.querySelectorAll(".zs button")]
            .map(b => [b.textContent, b.getBoundingClientRect()])
            .filter(([, r]) => r.width && (r.width < 44 || r.height < 44))
            .map(([t, r]) => `${t} ${Math.round(r.width)}x${Math.round(r.height)}`)
    );
    ok(!small.length, `44px targets ${small.join(" | ")}`);
    await tag(bots[1].name).tap();
    ok(await sheet.getByText(`At ${bots[1].name}`).isVisible(), "tapping a name aims a heckle there");
    await p.getByRole("button", { name: "Throw a Tomato" }).tap();
    ok(await sheet.isHidden(), "it leaves so you can see the tomato land");
    await tab("Bet").tap();
    ok(await sheet.isVisible(), "bets are pulled up");
    ok((await p.locator(".zs-panel").boundingBox()).y === top, "and the table does not jump");
    await p.touchscreen.tap(w / 2, 20);
    ok(await sheet.isHidden(), "a tap beside it puts it away");
    await tab("Bet").tap();
    await p.getByRole("radio", { name: bots[0].name }).tap();
    await p.getByRole("button", { name: `5 on me over ${bots[0].name}` }).tap();
    ok(
        await p.evaluate(id => lab.x.bets.value.some(b => b.from === "me" && b.to === id), bots[0].id),
        "a bet goes out"
    );
    await set({ turn: "me" });
    await p.waitForTimeout(200);
    ok(await sheet.isHidden(), "it leaves when it is your turn");
    await set({ turn: "me", choosing: true, total: 0 });
    await p.waitForTimeout(200);
    ok(await sheet.getByText("Who has to go next?").isVisible(), "picking a victim comes up by itself");
    await tag(bots[2].name).tap();
    ok(
        (await p.evaluate(() => lab.room.room.state.turn)) === bots[2].id,
        "tapping a name picks the victim too"
    );
    await p.close();
};
/** Thirty at one table: nobody's name may cover the count, and everybody can still be reached. */
const full = async () => {
    const ok = (yes, what) => {
        console.log(yes ? "  ok  " : "  FAIL", "30 players", what);
        if (!yes) bad++;
    };
    const p = await browser.newPage({ viewport: { width: 390, height: 780 }, hasTouch: true });
    p.on("pageerror", e => ok(false, `page error ${e.message}`));
    await p.goto(`${base}/labs/stammtisch/?idle&quick&seed=7&bots=40`);
    await p.waitForFunction(() => window.lab);
    const people = await p.evaluate(() => lab.room.room.state.players.map(x => ({ ...x })));
    ok(people.length === 30, `the table stops at ${people.length}`);
    ok(new Set(people.map(x => x.name)).size === 30, "no two share a name");
    const set = more =>
        p.evaluate(more => {
            const s = lab.room.room.state;
            Object.assign(s, { phase: "playing", choosing: false, total: 4, turn: "me" }, more);
            lab.d.receive({ t: "welcome", you: "me", state: structuredClone(s) });
        }, more);
    const last = people.at(-1);
    await set({ turn: people[12].id });
    await p.waitForTimeout(300);
    const names = await p.locator(".zs-tag:visible span").allTextContents();
    ok(
        names.join() === [people[12].name, people[13].name].join(),
        `only whose turn it is and who is next: ${names}`
    );
    await p.locator(".zs-tabs button", { hasText: "Heckle" }).tap();
    await p.getByLabel("Aim at").selectOption(last.id);
    ok(
        await p.locator(".zs-tag", { hasText: last.name }).isVisible(),
        "aiming at the last one shows them"
    );
    await p.locator(".zs-tabs button", { hasText: "Bet" }).tap();
    await p.getByLabel("Bet against").selectOption(last.id);
    await p.getByRole("button", { name: `5 on me over ${last.name}` }).tap();
    ok(
        await p.evaluate(id => lab.x.bets.value.some(b => b.from === "me" && b.to === id), last.id),
        "a bet against the last one"
    );
    await set({ choosing: true, total: 0 });
    await p.locator(".zs-victims button", { hasText: last.name }).tap();
    ok((await p.evaluate(() => lab.room.room.state.turn)) === last.id, "and the turn can go there");
    await p.close();
};
await Promise.all([check(390, 780), check(360, 640), full()]);
await browser.close();
console.log(bad ? `${bad} problems` : "all good");
process.exit(bad ? 1 : 0);
