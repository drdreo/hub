#!/usr/bin/env node
/**
 * What scripts/play.mjs can't know: the arriving flow of take a, timed, the gestures of take b, and what you can do
 * in take c while it is not your turn.
 *   node labs/drumherum/check.mjs [a|b|c]  from apps/owe-drahn-2, exits 1 on any problem
 *   node labs/drumherum/check.mjs --headed   watch it
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const headed = process.argv.includes("--headed"),
    base = process.env.BASE ?? "http://localhost:4300",
    out = "shots/drumherum";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
    headless: !headed,
    executablePath:
        process.env.CHROMIUM ?? (process.platform === "linux" ? "/usr/bin/chromium" : undefined),
    channel: process.platform === "linux" ? undefined : "chrome",
    args: ["--no-sandbox", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader"]
});
let bad = 0;
const ok = (yes, what) => {
    console.log(yes ? "  ok  " : "  FAIL", what);
    if (!yes) bad++;
};
const only = process.argv.find(x => /^[a-c]$/.test(x));
if (!only || only === "b") {
    console.log("take b, gestures");
    const p = await browser.newPage({ viewport: { width: 390, height: 780 } });
    p.on("pageerror", e => ok(false, `page error ${e.message}`));
    await p.goto(`${base}/labs/drumherum/?v=b&idle`);
    await p.waitForFunction(() => window.lab);
    await p.locator(".da-push").waitFor();
    const set = (total, more = {}) =>
        p.evaluate(
            ([total, more]) => {
                const r = lab.room.room;
                r.state = { ...r.state, phase: "playing", turn: "me", choosing: false, total, ...more };
                r.state.players = r.state.players.map(x => ({ ...x, lives: 6 }));
                r.timers.turn = null;
                lab.d.receive({ t: "welcome", you: "me", state: structuredClone(r.state) });
            },
            [total, more]
        );
    const state = () =>
        p.evaluate(() => {
            const s = lab.room.room.state;
            return { ...s, lives: s.players.find(x => x.id === "me").lives };
        });
    const c = await p.locator(".da-dial").boundingBox(),
        cx = c.x + c.width / 2,
        cy = c.y + c.height / 2;
    const rim = deg => [
        cx + 80 * Math.sin((deg * Math.PI) / 180),
        cy - 80 * Math.cos((deg * Math.PI) / 180)
    ];
    const turn = async (from, to) => {
        await p.mouse.move(...rim(from));
        await p.mouse.down();
        for (let i = 1; i <= 16; i++) await p.mouse.move(...rim(from + ((to - from) * i) / 16));
    };
    await set(12);
    await p.waitForTimeout(700);
    await turn(40, -40);
    await p.waitForTimeout(150);
    await p.screenshot({ path: `${out}/b-turning.png` });
    await p.mouse.up();
    ok((await state()).lives === 6, "half a turn is only fidgeting");
    await p.waitForTimeout(600);
    await turn(40, -140);
    await p.mouse.up();
    await p.waitForTimeout(100);
    let s = await state();
    ok(s.lives === 5 && s.choosing && s.total === 0, "turning it down to 0 burns a life");
    await p.waitForTimeout(3000);
    const v = await p.locator('[data-act="choose"]').nth(1).boundingBox();
    const id = await p.locator('[data-act="choose"]').nth(1).getAttribute("data-id");
    await p.mouse.move(cx, cy);
    await p.mouse.down();
    await p.mouse.move(cx, cy - 60, { steps: 4 });
    await p.mouse.move(v.x + v.width / 2, v.y + v.height / 2, { steps: 8 });
    await p.screenshot({ path: `${out}/b-aiming.png` });
    await p.mouse.up();
    ok((await state()).turn === id, "dragging from the button onto a face picks that victim");
    await set(8);
    await p.waitForTimeout(700);
    await turn(-30, -150);
    await p.mouse.up();
    await p.waitForTimeout(60);
    ok(
        await p.getByRole("status").getByText("Turns down from 10 up").isVisible(),
        "a locked knob says why"
    );
    ok((await state()).lives === 6, "and costs nothing");
    await p.mouse.move(cx, cy);
    await p.mouse.down();
    await p.mouse.move(cx, cy + 70, { steps: 4 });
    await p.mouse.up();
    ok((await state()).rolls === 0, "pulling back down is a change of mind");
    await p.mouse.move(cx, cy);
    await p.mouse.down();
    await p.mouse.move(cx + 40, cy - 90, { steps: 4 });
    await p.mouse.up();
    ok((await state()).rolls === 1, "a flick throws, once");
    await set(3);
    await p.waitForTimeout(300);
    await p.keyboard.press("Space");
    ok((await state()).rolls === 2, "space throws");
    await p.close();
}
if (!only || only === "c") {
    console.log("take c, two rounds");
    const p = await browser.newPage({ viewport: { width: 390, height: 780 } });
    p.on("pageerror", e => ok(false, `page error ${e.message}`));
    p.on("console", m => m.type() === "error" && ok(false, `console ${m.text().slice(0, 300)}`));
    await p.goto(`${base}/labs/drumherum/?v=c&fast=6`);
    await p.waitForFunction(() => window.lab);
    const button = name => p.getByRole("button", { name });
    await button(/^Trau di!/).click();
    ok(await p.locator(".zs-fling.say").first().isVisible(), "a remark flies");
    await p.waitForTimeout(800);
    await button("Throw a Tomato").click();
    ok((await p.locator(".zs-fling.toss").count()) > 0, "so does a tomato");
    await p.getByRole("tab", { name: "Bet" }).click();
    await p.getByRole("radio", { name: "Sepp" }).click();
    await button("5 on me over Sepp").click();
    ok(
        await p.waitForFunction(
            () => lab.x.bets.value.some(b => b.from === "me" && b.status !== "open"),
            null,
            {
                timeout: 8000
            }
        ),
        "a bot answers a side bet"
    );
    // Three bets against each other: the survivor of each pair is paid by the one who fell, nobody else is touched.
    const q = await browser.newPage();
    await q.goto(`${base}/labs/drumherum/?v=c&idle`);
    await q.waitForFunction(() => window.lab);
    const paid = await q.evaluate(() => {
        const x = lab.x,
            [a, b, c] = lab.room.room.state.players.filter(p => p.id !== "me").map(p => p.id);
        const bet = (from, to, n) => x.answer(x.offer(from, to, n), true);
        bet("me", a, 5);
        bet(b, "me", 10);
        bet(b, c, 1);
        x.act.on.died({ id: a });
        const first = { ...x.chips.value },
            open = x.bets.value.map(o => o.status);
        x.act.on.died({ id: "me" });
        return {
            first: [first.me, first[a], first[b]],
            open,
            me: x.chips.value.me,
            b: x.chips.value[b]
        };
    });
    ok(
        paid.first[0] === 5 && paid.first[1] === -5 && paid.first[2] === undefined,
        "outliving somebody takes the money from them"
    );
    ok(paid.open.join() === "won,on,on", "a death settles only that player's bets");
    ok(paid.me === -5 && paid.b === 10, "dying first pays the one still alive");
    await q.close();
    // Round one: play badly on purpose, so there is time to be dead.
    const round = async () => {
        let watched = false;
        for (const end = Date.now() + 90_000; Date.now() < end; await p.waitForTimeout(40)) {
            const s = await p.evaluate(() => {
                const v = lab.d.view.value;
                return { phase: v.phase, dead: !v.players.find(x => x.id === "me").lives };
            });
            if (s.phase === "over") break;
            if (s.dead && !watched && s.phase === "playing") {
                watched = true;
                await p.evaluate(() => document.querySelector("#zs-tab-bet").click());
                await p.waitForTimeout(60);
                ok((await p.locator(".zs-slip .go").count()) === 0, "the dead watch, they don't bet");
                continue;
            }
            await p.evaluate(() => document.querySelector('[data-act="roll"]:not(:disabled)')?.click());
        }
    };
    await p.locator('.zs-act [data-act="ready"]').click();
    await round();
    await p.locator(".zs-paper").waitFor({ timeout: 15000 });
    await p.waitForTimeout(900);
    await p.screenshot({ path: `${out}/c-paper-live.png` });
    const at = await p.evaluate(() => ({
        sum: Object.values(lab.x.chips.value).length,
        left: lab.x.bets.value.filter(b => b.status === "on" || b.status === "open").length,
        head: document.querySelector(".lead h2").textContent,
        awards: [...document.querySelectorAll(".stories h3")].map(e => e.textContent)
    }));
    console.log("      ", at.head, at.awards);
    ok(at.sum === 4 && at.awards.length > 0, "the paper has stories and the chips are counted");
    ok(at.left === 0, "no bet is left hanging after the round");
    await button(/^Revanche/).click();
    await p.waitForFunction(
        () => lab.d.view.value.round === 2 && lab.d.view.value.phase === "playing",
        null,
        {
            timeout: 20000
        }
    );
    ok(await p.locator(".zs-paper").isHidden(), "the rematch starts");
    await round();
    await p.locator(".zs-paper").waitFor({ timeout: 15000 });
    const wins = await p.evaluate(() =>
        [...document.querySelectorAll(".zs-paper tbody tr")].reduce(
            (n, r) => n + +r.cells[1].textContent,
            0
        )
    );
    ok(wins === 2, "the tally runs over both rounds");
    await p.close();
}
for (const [w, h] of only && only !== "a"
    ? []
    : [
          [390, 780],
          [360, 640],
          [960, 600]
      ]) {
    const tag = `${w}x${h}`;
    console.log(tag);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 500 });
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
    const p = await ctx.newPage();
    p.on("pageerror", e => ok(false, `page error ${e.message}`));
    p.on("console", m => m.type() === "error" && ok(false, `console ${m.text().slice(0, 300)}`));
    const shot = n => p.screenshot({ path: `${out}/a-${n}-${tag}.png` });
    const fits = async n =>
        ok(
            await p.evaluate(
                () =>
                    document.documentElement.scrollWidth <= innerWidth &&
                    [...document.querySelectorAll(".zu main")].every(
                        m => m.scrollWidth <= m.clientWidth
                    )
            ),
            `${n}: no sideways scroll`
        );
    const small = async n => {
        const xs = await p.evaluate(() => {
            const out = [];
            for (const b of document.querySelectorAll(".zu button, .zu input")) {
                const r = b.getBoundingClientRect();
                if (r.width && (r.width < 44 || r.height < 44))
                    out.push(`${b.textContent || b.id} ${Math.round(r.width)}x${Math.round(r.height)}`);
            }
            for (const e of document.querySelectorAll(".zu *"))
                if (
                    [...e.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()) &&
                    parseFloat(getComputedStyle(e).fontSize) < 14
                )
                    out.push(`text ${e.textContent}`);
            return out;
        });
        ok(!xs.length, `${n}: 44px targets, 14px text ${xs.join(" | ")}`);
    };
    const button = name => p.getByRole("button", { name });
    await p.goto(`${base}/labs/drumherum/?v=a`);
    await button("Make a table").waitFor();
    await p.waitForTimeout(1500);
    await shot("1-home");
    await fits("home");
    await small("home");

    // Joining by word: helped along, and told off.
    const word = p.getByLabel("or sit down at one");
    await word.fill("nope");
    await button("Join").click();
    ok(await p.getByRole("alert").isVisible(), "an unknown word is refused");
    await word.fill("kno");
    await button("Knödl-").click();
    await word.pressSequentially("wa");
    await shot("2-join");
    ok(await button("Knödl-Watschn").isVisible(), "the second word is suggested");

    // The timed run: a new player who touches nothing but the two buttons.
    await p.goto(`${base}/labs/drumherum/?v=a`);
    await button("Make a table").waitFor();
    const t0 = Date.now();
    await button("Make a table").click();
    await p.waitForTimeout(700);
    await shot("3-alone");
    await p.getByRole("button", { name: "Copy link" }).click();
    const link = await p.evaluate(() => navigator.clipboard.readText());
    ok(/room=[a-z]+-[a-z]+$/.test(link), `the link is sayable: ${link}`);
    await p.locator(".zu-seat").nth(3).waitFor({ timeout: 15000 });
    await p.waitForTimeout(500);
    await shot("4-friends");
    await fits("table");
    await small("table");
    await p.waitForFunction(() => document.querySelectorAll(".zu-mat.flipped").length >= 3);
    await p.locator('.zu [data-act="ready"]').click();
    await p.waitForFunction(() => window.lab.d.view.value.phase === "playing");
    await p.waitForTimeout(250);
    await shot("5-handover");
    // The first throw may be anyone's.
    await p
        .waitForFunction(
            () => {
                const roll = document.querySelector('[data-act="roll"]:not([disabled])');
                if (roll) roll.click();
                return document.querySelector(".zu-stopwatch");
            },
            null,
            { timeout: 20000, polling: 50 }
        )
        .catch(() => ok(false, "no first throw"));
    const s = (Date.now() - t0) / 1000;
    ok(s < 20, `first throw after ${s.toFixed(1)} s`);
    ok(await p.locator(".zu").isHidden(), "the cloth is gone");
    await shot("6-game");

    // The friend's phone, from the link.
    await p.goto(link);
    await button("Sit down").waitFor();
    await p.waitForTimeout(900);
    await shot("7-invited");
    await fits("invited");
    await button("Sit down").click();
    await p
        .getByRole("button", { name: /free. Put a bot/ })
        .first()
        .click();
    await p.getByRole("button", { name: /^Send .* home/ }).click();
    ok((await p.getByRole("button", { name: /^Send .* home/ }).count()) === 0, "a bot comes and goes");
    ok(
        await p.getByRole("img", { name: /^Kathi/ }).isVisible(),
        "removing a bot leaves the friends alone"
    );
    await button("Raise the stake").click();
    await button("Raise the stake").click();
    ok(await p.getByText("25 chips each").isVisible(), "the stake goes up");
    await button("Show the QR code big").click();
    await p.waitForTimeout(200);
    await shot("8-qr");
    await p.keyboard.press("Escape");
    await ctx.close();
}
await browser.close();
console.log(bad ? `${bad} problems` : "all good");
process.exit(bad ? 1 : 0);
