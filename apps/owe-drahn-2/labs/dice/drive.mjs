#!/usr/bin/env node
/**
 * Plays with a real pointer: grabs, shakes, flicks, lets go too softly, throws for fun in the lobby.
 *   node labs/dice/drive.mjs [a|b|c] [--phone]      writes shots/dice-drive-<take>.png
 */
import { writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
const take = process.argv[2] ?? "a",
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
let bad = 0;
p.on("pageerror", e => (bad++, console.log("PAGE ERROR", e.message)));
p.on(
    "console",
    m =>
        m.type() === "error" &&
        !/404/.test(m.text()) &&
        (bad++, console.log("CONSOLE", m.text().slice(0, 300)))
);
p.setDefaultTimeout(180000);
await p.goto(`http://localhost:4300/labs/dice/?v=${take}&bots=1&low&seed=5`);
await p.waitForFunction(() => window.lab?.d.ctx.shared.die);
await p.evaluate(() => {
    window.seen = [];
    window.sent = [];
    const fire = lab.d.fire.bind(lab.d),
        send = lab.d.send;
    lab.d.fire = (e, n) => (seen.push(e), fire(e, n));
    lab.d.send = m => (sent.push(m), send(m));
});
const shots = [],
    snap = async name => shots.push([name, (await p.screenshot()).toString("base64")]);
const at = () =>
    p.evaluate(() => {
        const s = lab.d.ctx.shared.die.position.clone().project(lab.d.stage.camera);
        return [((s.x + 1) / 2) * innerWidth, ((1 - s.y) / 2) * innerHeight];
    });
const ok = (name, yes, more = "") => (yes || bad++, console.log(yes ? "ok  " : "FAIL", name, more));
const myTurn = () =>
    p.waitForFunction(
        () => {
            const v = lab.d.view.value;
            return v.phase === "playing" && v.turn === "me" && !v.busy;
        },
        null,
        { timeout: 60000 }
    );
const wait = ms => p.waitForTimeout(ms);
/** This machine draws a few frames a second, so a real flick arrives in slow motion. Send one with honest timestamps. */
const flick = (x, y, dx, dy) =>
    p
        .evaluate(
            ([x, y, dx, dy]) => {
                const el = lab.d.stage.renderer.domElement,
                    t0 = performance.now();
                for (let i = 1; i <= 8; i++) {
                    const e = new PointerEvent(i < 8 ? "pointermove" : "pointerup", {
                        pointerId: 1,
                        clientX: x + dx * Math.min(i, 7),
                        clientY: y + dy * Math.min(i, 7),
                        bubbles: true
                    });
                    Object.defineProperty(e, "timeStamp", { value: t0 + i * 14 });
                    el.dispatchEvent(e);
                }
            },
            [x, y, dx, dy]
        )
        .then(() => p.mouse.up());
const rolls = () => p.evaluate(() => sent.filter(m => m.t === "roll"));
await wait(800);

// For fun, before the round.
let [x, y] = await at();
await p.mouse.move(x, y);
await p.mouse.down();
await flick(x, y, 5, -17);
const toy = await p.evaluate(() => sent.find(m => m.kind === "dice:toy")?.data);
ok("a throw for fun in the lobby is shown to everyone", !!toy, JSON.stringify(toy?.throw));
await wait(4500);
await snap("lobby toy");

await p.locator('[data-act="ready"]').click();
await myTurn();
await wait(900);
[x, y] = await at();
await p.mouse.move(x, y);
await p.mouse.down();
await wait(250);
await p.mouse.move(x + 3, y - 3);
await wait(300);
await p.mouse.up();
ok("letting go gently is not a throw", (await rolls()).length === 0);
await wait(600);

[x, y] = await at();
await p.mouse.move(x, y);
await p.mouse.down();
for (let i = 0; i < 26; i++)
    (await p.mouse.move(x + (i % 4 < 2 ? 34 : -34), y - 40 + (i % 3) * 14), await wait(18));
await snap("shaking");
const hold = await p.evaluate(() => sent.filter(m => m.kind === "dice:hold").map(m => m.data));
ok(
    "others are told about the shaking",
    hold.length > 1 && Math.max(...hold.map(h => h.s)) > 0.2,
    `${hold.length} signals, up to ${Math.max(...hold.map(h => h.s))}`
);
await flick(x, y - 40, -6, -16);
await wait(60);
await snap("just let go");
let r = await rolls();
ok("a flick rolls", r.length === 1, JSON.stringify(r[0]?.throw));
ok(
    "up and to the left goes away and to the left",
    r[0]?.throw.angle < -0.05 && r[0]?.throw.power > 0.15
);
await p.waitForFunction(() => seen.some(e => e.type === "rolled" && e.id === "me"));
const e = await p.evaluate(() => seen.find(e => e.type === "rolled" && e.id === "me"));
ok(
    "the server replays my own throw",
    JSON.stringify(e.throw) === JSON.stringify(r[0].throw),
    `die ${e.die}`
);
await p.waitForFunction(() => {
    const v = lab.d.view.value;
    return v.turn !== "me";
});
await snap(`landed on ${e.die}`);

// Someone else holds it: the table must see it move at their seat.
await p
    .waitForFunction(() => lab.d.view.value.turn?.startsWith("bot") && !lab.d.view.value.busy, null, {
        timeout: 20000
    })
    .catch(() => {});
await snap("the bot fidgets");
if (take === "b") {
    // From 10 up the thrower may lift the slammed cup by hand.
    await p.evaluate(() => lab.pose({ phase: "playing", turn: "me", total: 15 }));
    await wait(300);
    await p.evaluate(() => {
        lab.d.view.value = { ...lab.d.view.value, busy: true };
        window.t0 = lab.d.clock.t;
        void lab
            .fire({
                type: "rolled",
                id: "me",
                die: 3,
                before: 15,
                total: 15,
                counted: false,
                bust: false,
                seed: 9,
                throw: { angle: 0.1, power: 0.5, spin: 0 }
            })
            .then(() => (window.t1 = lab.d.clock.t));
    });
    await p.waitForFunction(() => lab.d.clock.t - t0 > 1.1);
    await p.mouse.move(400, 300);
    await p.mouse.down();
    await p.mouse.move(400, 262);
    await wait(120);
    await snap("peeking by hand");
    await p.mouse.move(400, 120);
    await p.mouse.up();
    await p.waitForFunction(() => window.t1);
    ok(
        "lifting by hand is quicker and others are told",
        await p.evaluate(() => sent.some(m => m.kind === "dice:peek")),
        `${(await p.evaluate(() => t1 - t0)).toFixed(2)} s`
    );
}
const g = await b.newPage({ viewport: { width: phone ? 1500 : 1440, height: 100 } });
await g.setContent(
    `<body style="margin:0;display:grid;grid-template-columns:repeat(${
        phone ? 5 : 3
    },1fr);font:14px sans-serif">${shots
        .map(
            ([n, s]) =>
                `<div style="position:relative"><img style="width:100%;display:block" src="data:image/png;base64,${s}"><b style="position:absolute;left:4px;bottom:4px;background:#000;color:#fff;padding:2px 6px">${n}</b></div>`
        )
        .join("")}`
);
writeFileSync(`shots/dice-drive-${take}.png`, await g.screenshot({ fullPage: true }));
await b.close();
console.log(bad ? `${bad} problem(s)` : "all good");
process.exit(bad ? 1 : 0);
