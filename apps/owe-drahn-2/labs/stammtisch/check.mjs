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
    // Four 3D tables at once are too much for software rendering, so use the graphics card where there is one.
    args:
        process.platform === "darwin"
            ? [
                  "--use-angle=metal",
                  "--disable-background-timer-throttling",
                  "--disable-renderer-backgrounding"
              ]
            : [
                  "--no-sandbox",
                  "--enable-unsafe-swiftshader",
                  "--use-gl=angle",
                  "--use-angle=swiftshader"
              ]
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
    await p.goto(`${base}/labs/stammtisch/?idle&quick&low&seed=7`);
    await p.waitForFunction(() => window.lab, null, { timeout: 60_000 });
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
    const inside = await p
        .waitForFunction(
            e => {
                const r = e.getBoundingClientRect();
                return (
                    r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight + 0.5
                );
            },
            await slip.elementHandle(),
            { timeout: 4000 }
        )
        .then(() => true)
        .catch(() => false);
    ok(inside, "and it fits the screen");
    await p.getByRole("button", { name: "5 chips", exact: true }).tap();
    await button(`Outlive ${bots[0].name}`).tap();
    ok(
        await p.evaluate(id => lab.x.bets.value.some(b => b.from === "me" && b.to === id), bots[0].id),
        "a bet goes out"
    );
    await button("Done").tap();
    ok(await slip.isHidden(), "and the slip goes away");
    const sheet = p.locator("#pl-body"),
        bets = async () => {
            await p.getByRole("button", { name: "more", exact: true }).tap();
            await p.getByRole("tab", { name: "Bets" }).tap();
        },
        tag = n => p.locator(".pl-tag", { hasText: n }),
        turn = () => p.evaluate(() => lab.room.room.state.turn);
    await set({ turn: bots[0].id });
    await p.waitForTimeout(500);
    ok(await sheet.isHidden(), "nothing is pulled up to begin with");
    const top = (await p.locator(".pl-panel").boundingBox()).y;
    ok(top / h > 0.62, `the table gets ${Math.round((top / h) * 100)}% of the screen`);
    const small = await p.evaluate(() =>
        // The name tags reach further than they look.
        [...document.querySelectorAll(".pl button:not(.pl-tag)")]
            .map(b => [b.textContent, b.getBoundingClientRect()])
            .filter(([, r]) => r.width && (r.width < 44 || r.height < 44))
            .map(([t, r]) => `${t} ${Math.round(r.width)}x${Math.round(r.height)}`)
    );
    ok(!small.length, `44px targets ${small.join(" | ")}`);
    await tag(bots[1].name).tap();
    ok(await sheet.getByText(`At ${bots[1].name}`).isVisible(), "tapping a name aims a heckle there");
    await sheet.getByRole("button", { name: "Throw a Tomato" }).tap();
    ok(await sheet.isHidden(), "it leaves so you can see the tomato land");
    await bets();
    ok(await sheet.isVisible(), "bets are pulled up");
    ok((await p.locator(".pl-panel").boundingBox()).y === top, "and the table does not jump");
    await p.touchscreen.tap(w / 2, h * 0.36);
    ok(await sheet.isHidden(), "a tap beside it puts it away");
    await bets();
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
    const sheetOf = p.getByRole("group", { name: "Who goes next?" });
    ok(await sheetOf.isVisible(), "picking a victim comes up by itself");
    await p.waitForTimeout(400);
    ok(!(await tag(bots[2].name).count()), "no name is left on the table to hit by accident");
    await sheetOf.getByRole("button", { name: bots[2].name }).tap();
    ok((await turn()) === bots[2].id, "a row in the list does");
    await set({ turn: "me", total: 4 });
    await p.waitForTimeout(400);
    await p.locator(".pl-act .owe").tap({ force: true });
    ok(
        await p.getByText("Only from 10. You're at 4.").first().isVisible(),
        "owe drahn says when it works"
    );
    ok((await turn()) === "me", "and costs nothing before that");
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
    await p.goto(`${base}/labs/stammtisch/?idle&quick&low&seed=7&bots=40`);
    await p.waitForFunction(() => window.lab, null, { timeout: 60_000 });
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
    const strip = p.locator(".pl-strip button");
    ok((await strip.count()) >= 29, `everybody is in the strip: ${await strip.count()}`);
    const now = await p.locator(".pl-strip .turn").boundingBox();
    ok(now.x >= 0 && now.x + now.width <= 390, "and it follows whose turn it is");
    ok(
        (await p.locator(".pl-strip .turn").textContent()).includes(people[12].name),
        "which stands out with its name"
    );
    ok(!(await p.locator(".pl-tag:visible").count()), "and no names cover the table");
    await tag.tap();
    ok(await p.getByText(`At ${last.name}`).isVisible(), "tapping the last one's die aims there");
    await set({ choosing: true, total: 0 });
    await p.waitForTimeout(400);
    await p.locator(".pl-victims button", { hasText: last.name }).tap();
    ok((await p.evaluate(() => lab.room.room.state.turn)) === last.id, "and the turn can go there");
    await p.close();
};
/** No name may stand on a number, whoever is on turn: 10 is where turning down starts. */
const numbers = async (w, h) => {
    const p = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: true });
    p.on("pageerror", e => {
        console.log("  FAIL", `${w}x${h}`, `page error ${e.message}`);
        bad++;
    });
    await p.goto(`${base}/labs/stammtisch/?idle&quick&low&seed=7&bots=3`);
    await p.waitForFunction(() => window.lab?.world?.place(), null, { timeout: 60_000 });
    const wrong = [];
    for (const names of [
        ["Gustl", "Resi", "Sepp", "Vroni", "Franzl", "Mitzi", "Poldi", "Burgi"],
        [
            "Gustl",
            "Maximiliane Kern",
            "Resi",
            "Bartholomäus Wu",
            "Zenzi",
            "Schani",
            "Wilhelmine M.",
            "Poldi"
        ]
    ])
        for (let n = 2; n <= 8; n++)
            for (let turn = 0; turn < n; turn++)
                wrong.push(
                    ...(await p.evaluate(
                        async ([names, n, turn]) => {
                            const id = i => (i ? `p${i}` : "me"),
                                players = names.slice(0, n).map((name, i) => ({
                                    ...{ id: id(i), name, lives: 6 - (i % 6), look: i, bot: i > 1 },
                                    ...{ ready: false, connected: true, wins: 0 }
                                }));
                            lab.x.bets.value = turn
                                ? [{ id: "b", from: "me", to: id(turn), amount: 10, status: "on" }]
                                : [];
                            lab.pose({
                                ...{
                                    phase: "playing",
                                    round: 2,
                                    rolls: 5,
                                    choosing: false,
                                    winner: null
                                },
                                ...{ total: 13, turn: id(turn), players }
                            });
                            const tags = () => [...document.querySelectorAll(".pl-tag")],
                                wait = ms => new Promise(r => setTimeout(r, ms));
                            // Until they stand still.
                            await wait(300);
                            for (let was = "", still = 0, i = 0; i < 60 && still < 4; i++) {
                                const now = tags()
                                    .map(e => {
                                        const r = e.getBoundingClientRect();
                                        return `${Math.round(r.x)} ${Math.round(r.y)}`;
                                    })
                                    .join();
                                still = now === was ? still + 1 : 0;
                                was = now;
                                await wait(60);
                            }
                            // The outline of the ring, as the camera sees it. RING.out in src/places/ring.ts.
                            const { camera, el } = lab.d.ctx.stage,
                                V = lab.d.ctx.rig.pos.constructor,
                                line = Array.from({ length: 72 }, (_, i) => {
                                    const a = (i / 36) * Math.PI,
                                        v = new V(Math.cos(a) * 4.84, 0, Math.sin(a) * 4.84).project(
                                            camera
                                        );
                                    return [
                                        ((v.x + 1) / 2) * el.clientWidth,
                                        ((1 - v.y) / 2) * el.clientHeight
                                    ];
                                }),
                                inside = (x, y) =>
                                    line.reduce((odd, [ax, ay], i) => {
                                        const [bx, by] = line[(i + 1) % line.length];
                                        return ay > y !== by > y &&
                                            x < ((bx - ax) * (y - ay)) / (by - ay) + ax
                                            ? !odd
                                            : odd;
                                    }, false),
                                out = [];
                            for (const t of tags())
                                for (const e of t.querySelectorAll(".plate, .pl-cup, .pl-beer")) {
                                    const r = e.getBoundingClientRect(),
                                        touches =
                                            line.some(
                                                ([x, y]) =>
                                                    x > r.left &&
                                                    x < r.right &&
                                                    y > r.top &&
                                                    y < r.bottom
                                            ) ||
                                            [r.left, r.right].some(x =>
                                                [r.top, r.bottom].some(y => inside(x, y))
                                            );
                                    if (touches)
                                        out.push(
                                            `${t.querySelector(".n").textContent} (${n}, turn ${turn})`
                                        );
                                }
                            return out;
                        },
                        [names, n, turn]
                    ))
                );
    const some = [...new Set(wrong)];
    console.log(
        some.length ? "  FAIL" : "  ok  ",
        `${w}x${h}`,
        `no name stands on a number ${some.slice(0, 6).join(", ")}`
    );
    if (some.length) bad++;
    await p.close();
};
/** The moments everybody should shout about: a card for each, on the right phone, and gone again. */
const moments = async () => {
    const ok = (yes, what) => {
        console.log(yes ? "  ok  " : "  FAIL", "big moments", what);
        if (!yes) bad++;
    };
    const p = await browser.newPage({ viewport: { width: 375, height: 667 }, hasTouch: true });
    p.on("pageerror", e => ok(false, `page error ${e.message}`));
    await p.goto(`${base}/labs/stammtisch/?idle&quick&manual&low&seed=7&bots=4`);
    await p.waitForFunction(() => window.lab?.world?.place());
    /** Set the table, play these events, and read the cards and the count after each of these ms. */
    const play = (state, events, at) =>
        p.evaluate(
            async ([state, events, at]) => {
                const s = structuredClone(lab.room.room.state),
                    ids = s.players.map(x => x.id),
                    id = x => (typeof x === "number" ? ids[x] : x);
                lab.pose({ ...s, phase: "playing", round: 1, ...state, turn: id(state.turn) });
                await lab.step(300);
                void (async () => {
                    for (const e of events)
                        await lab.fire({
                            seed: 5,
                            throw: { angle: 0.2, power: 0.6, spin: 0 },
                            ...e,
                            id: id(e.id),
                            target: id(e.target)
                        });
                })();
                const seen = [];
                let t = 0;
                for (const ms of at) {
                    await lab.step(ms - t);
                    t = ms;
                    const cards = [...document.querySelectorAll(".om > *")].map(e => e.innerText ?? "");
                    seen.push({ text: cards.join(" "), shown: lab.world.shown.value });
                }
                return seen;
            },
            [state, events, at]
        );
    const dead = i => [
        { type: "rolled", id: i, die: 6, before: 11, total: 17, counted: true, bust: true },
        { type: "died", id: i, total: 17, livesLost: 5, alive: 4 },
        { type: "turn", id: (i + 1) % 5, from: null, why: "next" }
    ];
    const his = await play({ turn: 2, total: 11 }, dead(2), [2700, 5200]);
    ok(/11 \+ 6 = 17\./.test(his[0].text), "a death says how it came to this");
    ok(his[0].shown <= 15, `and the count never goes over 15: ${his[0].shown}`);
    ok(!his[1].text.trim(), "the notice goes away by itself");
    const mine = await play({ turn: 0, total: 11 }, dead(0), [2700]);
    ok(/You[^]*only pay for owe drahn/.test(mine[0].text), "the first own death explains the lives");
    const again = await play({ turn: 0, total: 11 }, dead(0), [2700]);
    ok(!/only pay/.test(again[0].text), "but only the first");
    const owe = await play(
        { turn: 1, total: 13 },
        [{ type: "owed", id: 1, from: 13, lives: 4 }],
        [500, 1300]
    );
    ok(owe[0].shown === 13 && owe[1].shown === 0, "the count waits for the die to be slammed down");
    const give = [
        { type: "chose", id: 2, target: 0 },
        { type: "turn", id: 0, from: null, why: "chosen" }
    ];
    const got = await play({ turn: 2, total: 0, choosing: true }, give, [700]);
    ok(/gives it to\s*YOU/.test(got[0].text), "the victim is told who did it");
    const bell = await play(
        { turn: 4, total: 13 },
        [
            { type: "rolled", id: 4, die: 2, before: 13, total: 15, counted: true, bust: false },
            { type: "turn", id: 0, from: null, why: "next" }
        ],
        [2600, 3500]
    );
    ok(/Fuchzehn!/.test(bell[0].text), "fifteen gets its bell");
    ok(/Only a 3 saves you/.test(bell[1].text), "and the next one is told what it means");
    ok((await p.title()) === "Du bist dran!", "the tab calls whoever has to roll");
    await p.close();
};
await Promise.all([check(390, 780), check(360, 640), full(), moments()]);
await Promise.all(
    [
        [375, 667],
        [360, 640],
        [390, 844],
        [360, 800],
        [412, 915]
    ].map(([w, h]) => numbers(w, h))
);
await browser.close();
console.log(bad ? `${bad} problems` : "all good");
process.exit(bad ? 1 : 0);
