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
    const slip = p.getByRole("dialog", { name: "Bets" }),
        button = name => p.getByRole("button", { name });
    await button(`Bet against ${bots[0].name}`).tap();
    ok(await slip.isVisible(), "tapping a face in the lobby opens the slip");
    const inside = await slip.evaluate(e => {
        const r = e.getBoundingClientRect();
        return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
    });
    ok(inside, "and it fits the screen");
    await button("5 chips").tap();
    await button(`Outlive ${bots[0].name}`).tap();
    ok(
        await p.evaluate(id => lab.x.bets.value.some(b => b.from === "me" && b.to === id), bots[0].id),
        "a bet goes out"
    );
    await button("Done").tap();
    ok(await slip.isHidden(), "and the slip goes away");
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
    ok(!(await sheet.locator(".go").count()), "nobody can bet once the round runs");
    ok(
        await p.evaluate(id => {
            const n = lab.x.bets.value.length;
            lab.x.propose(id, 5);
            return lab.x.bets.value.length === n;
        }, bots[1].id),
        "not even with a trick"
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
/** Thirty at one table: everybody's die can be read, and everybody can still be reached. */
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
    const last = people.at(-1),
        slip = p.getByRole("dialog", { name: "Bets" });
    await p.getByRole("button", { name: "Bet", exact: true }).tap();
    await slip.getByRole("radio", { name: last.name }).tap();
    await slip.getByRole("button", { name: `Outlive ${last.name}` }).tap();
    ok(
        await p.evaluate(id => lab.x.bets.value.some(b => b.from === "me" && b.to === id), last.id),
        "a bet against the last one"
    );
    await slip.getByRole("button", { name: "Done" }).tap();
    const tag = p.getByRole("button", { name: `${last.name},` });
    await set({ turn: people[12].id });
    await p.waitForTimeout(400);
    const seen = await p.evaluate(() =>
        [...document.querySelectorAll(".zs-tag .zs-die")]
            .map(e => e.getBoundingClientRect())
            .filter(r => r.width && r.left >= 0 && r.right <= innerWidth && r.top >= 0)
            .map(r => [r.left + r.width / 2, r.top + r.height / 2])
    );
    ok(seen.length === 29, `${seen.length} dice are on the screen`);
    ok(
        seen.every(([x, y], i) => seen.every(([u, v], j) => i === j || Math.hypot(x - u, y - v) > 14)),
        "none hides another"
    );
    const names = await p.locator(".zs-tag span:visible").allTextContents();
    ok(names.join() === people[12].name, `only whose turn it is has a name: ${names}`);
    await tag.tap();
    ok(await p.getByText(`At ${last.name}`).isVisible(), "tapping the last one's die aims there");
    await set({ choosing: true, total: 0 });
    await p.locator(".zs-victims button", { hasText: last.name }).tap();
    ok((await p.evaluate(() => lab.room.room.state.turn)) === last.id, "and the turn can go there");
    await p.close();
};
await Promise.all([check(390, 780), check(360, 640), full()]);
await browser.close();
console.log(bad ? `${bad} problems` : "all good");
process.exit(bad ? 1 : 0);
