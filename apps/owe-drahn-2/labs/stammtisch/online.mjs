#!/usr/bin/env node
/**
 * Stammtisch with several people, each in a browser of their own, against a real game server. Takes about a minute.
 *   node labs/stammtisch/online.mjs   from apps/owe-drahn-2, with vite and the Go server running
 *   BASE (default http://localhost:4300), SHOTS=1 writes pictures to shots/online. Exits 1 on any problem.
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const base = process.env.BASE ?? "http://localhost:4300";
const browser = await chromium.launch({
    executablePath:
        process.env.CHROMIUM ?? (process.platform === "linux" ? "/usr/bin/chromium" : undefined),
    channel: process.platform === "linux" ? undefined : "chrome",
    // Several 3D tables at once are too much for software rendering, so use the graphics card where there is one.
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
const ok = (yes, what) => {
    console.log(yes ? "  ok  " : "  FAIL", what);
    if (!yes) bad++;
};
const DESK = { width: 960, height: 600 },
    PHONE = { width: 390, height: 780 };
const person = async (who, viewport, path = "/") => {
    const ctx = await browser.newContext({ viewport, hasTouch: viewport === PHONE });
    const p = await ctx.newPage();
    p.on("pageerror", e => ok(false, `${who}: page error ${e.message}`));
    p.on(
        "console",
        m =>
            m.type() === "error" &&
            !/favicon|404/.test(m.text()) &&
            ok(false, `${who}: console ${m.text().slice(0, 300)}`)
    );
    await p.goto(base + path, { waitUntil: "domcontentloaded" });
    await p.waitForFunction(() => window.game);
    return p;
};
const see = p =>
    p.evaluate(() => ({
        ...game.view.value,
        me: game.me.value,
        stake: extras.stake.value,
        chips: extras.chips.value,
        bets: extras.bets.value
    }));
/** Wait until the screen agrees, and say so. */
const until = async (p, what, fn, arg, timeout = 8000) => {
    try {
        await p.waitForFunction(fn, arg, { timeout, polling: 100 });
        ok(true, what);
    } catch {
        ok(false, `${what} ${JSON.stringify(await see(p)).slice(0, 900)}`);
    }
};
const shot = async (p, name) => {
    if (!process.env.SHOTS) return;
    mkdirSync("shots/online", { recursive: true });
    await p.screenshot({ path: `shots/online/${name}.png` });
};
const button = (p, name) => p.getByRole("button", { name });
const act = (p, a) => p.locator(`[data-act="${a}"]:not([disabled])`).first();

async function friends() {
    const a = await person("Gustl", DESK);
    await a.getByLabel("They call you").fill("Gustl");
    await button(a, "Next face").click();
    const face = await a.evaluate(() => document.querySelector(".zu-facename").textContent);
    await button(a, "Make a table").click();
    await until(
        a,
        "the first one sits down",
        () => game.me.value && game.view.value.players.length === 1
    );
    const link = await a.evaluate(() => location.search);
    ok(/^\?room=[a-z-]+$/.test(link), `the address is the invitation: ${link}`);

    const b = await person("Resi", PHONE, `/${link}`);
    ok(await b.getByText("They want you at").isVisible(), "a friend's link shows which table it is");
    await b.getByLabel("They call you").fill("Resi");
    await shot(b, "invited");
    await button(b, "Sit down").click();
    for (const p of [a, b])
        await until(
            p,
            "both see both names",
            () => game.view.value.players.map(p => p.name).join() === "Gustl,Resi"
        );
    const [pa, pb] = [await see(a), await see(b)];
    ok(pa.players[0].look === pb.players[0].look, `and the face that was picked: ${face}`);
    ok(pa.players[0].look !== pa.players[1].look, "no two have the same one");
    ok(!(await b.getByText("your friends are made up").count()), "nobody is made up");
    await act(a, "ready").click();
    await until(b, "one is ready", () => game.view.value.players[0].ready);
    await button(b, /Change the stake/).tap();
    await button(b, "Raise the stake").tap();
    await until(
        a,
        "a new stake shows up for everybody, and has to be agreed to",
        () => extras.stake.value === 10 && !game.view.value.players[0].ready
    );
    ok(await a.getByText("Resi made it 10 chips. Still in?").isVisible(), "together with who it was");
    ok((await act(a, "ready").textContent()) === "Passt, 10 chips", "and what a yes means now");
    await button(b, "Done").tap();
    // Bets are made here, before the round.
    await button(b, "Bet against Gustl").tap();
    await button(b, "5 chips").tap();
    await b.waitForTimeout(600);
    await shot(b, "slip");
    await button(b, "Outlive Gustl").tap();
    await button(b, "Done").tap();
    await a.getByRole("alertdialog").waitFor();
    await a.waitForTimeout(600);
    await shot(a, "asked");
    await a.getByRole("alertdialog").getByRole("button", { name: "Passt" }).click();
    await until(b, "a bet is offered and taken", () => extras.bets.value[0]?.status === "on");
    await shot(a, "lobby-desktop");
    await shot(b, "lobby-phone");

    await act(a, "ready").click();
    await act(b, "ready").click();
    await until(
        a,
        "the round starts",
        () => game.view.value.phase === "playing" && !game.view.value.busy
    );

    await b.waitForTimeout(400);
    ok(await b.locator(".pl-tag .pl-bet").isVisible(), "the bet sticks to who it is against");
    await b.evaluate(() => document.querySelector(".pl-row .more").click());
    await b.getByRole("tab", { name: "Bets" }).tap();
    ok(await b.locator(".zs-slip li.on").isVisible(), "the bet can be watched");
    ok(!(await b.locator(".zs-slip .go").count()), "but nobody can make a new one");
    await shot(b, "watching-bets");

    const c = await person("Zenzi", PHONE, `/${link}`);
    await c.getByLabel("They call you").fill("Zenzi");
    await c.getByText("They're mid-round.").waitFor({ timeout: 12000 });
    ok(true, "the invitation says that they are playing already");
    await button(c, "Come in and watch").click();
    await c.getByText("You're watching.").waitFor({ timeout: 8000 });
    ok(true, "whoever comes too late watches");
    await c.waitForTimeout(400);
    await shot(c, "watching");

    await a.getByRole("button", { name: "more", exact: true }).click();
    await a.getByRole("tab", { name: "Heckle" }).click();
    await button(a, "Oida!").click();
    await b.locator(".zs-fling.say", { hasText: "Oida!" }).waitFor({ timeout: 4000 });
    ok(true, "a heckle arrives");
    await shot(b, "heckled");
    ok(
        await b.evaluate(() => [...document.querySelectorAll("body > div")].every(e => !e.scrollTop)),
        "and the table has not slid away"
    );

    const seat = (await see(a)).me;
    await a.reload();
    await until(
        a,
        "a reload in the middle of a round gives the seat back",
        s => game.me.value === s,
        seat
    );
    ok(
        await a
            .locator(".zu")
            .waitFor({ state: "hidden", timeout: 3000 })
            .then(() => true)
            .catch(() => false),
        "without the lobby in the way"
    );

    // Nobody turns it down, so somebody falls soon. That is the end of a round for two.
    let end = Date.now() + 60_000;
    while (Date.now() < end && (await see(b)).phase === "playing") {
        for (const p of [a, b]) {
            const s = await see(p);
            if (s.turn === s.me && !s.busy)
                await act(p, "roll")
                    .click({ timeout: 1000 })
                    .catch(() => {});
        }
        await b.waitForTimeout(100);
    }
    await until(b, "somebody wins", () => game.view.value.phase === "over");
    await a.waitForTimeout(2500);
    const [ea, eb] = [await see(a), await see(b)],
        lost = ea.players.find(p => p.id !== ea.winner).id;
    ok(
        ea.chips[ea.winner] === 15 && ea.chips[lost] === -15,
        `stake and bet are paid: ${JSON.stringify(ea.chips)}`
    );
    ok(JSON.stringify(ea.chips) === JSON.stringify(eb.chips), "both have the same tally");
    await shot(b, "paper");
    await until(
        c,
        "the late one gets a seat for the next round",
        () =>
            game.me.value && game.view.value.phase === "lobby" && game.view.value.players.length === 3,
        null,
        15_000
    );
    await c.waitForTimeout(700);
    await shot(c, "seated");
    ok(await act(c, "ready").isVisible(), "and can get ready");
}

async function bots() {
    const a = await person("Pepi", PHONE);
    await a.getByLabel("They call you").fill("Pepi");
    await button(a, "Make a table").click();
    await until(a, "one more sits down alone", () => game.view.value.players.length === 1);
    for (const n of [2, 3]) {
        await button(a, /Put a bot/).tap();
        await until(a, `bot ${n - 1} sits down`, n => game.view.value.players.length === n, n);
    }
    const [, first, second] = (await see(a)).players;
    await button(a, `Send ${first.name} home`).tap();
    await until(
        a,
        "a bot goes home, and it is the right one",
        id => game.view.value.players.map(p => p.id)[1] === id && game.view.value.players.length === 2,
        second.id
    );
    await a.evaluate(id => extras.propose(id, 5), second.id);
    await until(a, "a bot answers a bet", () =>
        ["on", "declined"].includes(extras.bets.value[0]?.status)
    );
    await act(a, "ready").tap();
    await until(
        a,
        "the round starts",
        () => game.view.value.phase === "playing" && !game.view.value.busy
    );
    await a.evaluate(id => extras.propose(id, 5), second.id);
    await a
        .getByText("Bets are made before the round starts.")
        .first()
        .waitFor({ state: "attached", timeout: 4000 });
    ok((await see(a)).bets.length === 1, "the server refuses bets during the round");
}

async function goodbye() {
    const a = await person("Loisl", DESK),
        name = "Loisl";
    await a.getByLabel("They call you").fill(name);
    await button(a, "Make a table").click();
    await until(a, "Loisl sits down", () => game.view.value.players.length === 1);
    const link = await a.evaluate(() => location.search);
    const b = await person("Burgi", DESK, `/${link}`);
    await button(b, "Sit down").click();
    await until(a, "with a friend", () => game.view.value.players.length === 2);
    await button(b, "Leave the table").click();
    await until(a, "leaving frees the seat at once", () => game.view.value.players.length === 1);
    ok(await button(b, "Make a table").isVisible(), "and leads back to the front door");
    ok((await b.evaluate(() => location.search)) === "", "with a clean address");
    await b.reload();
    ok(await button(b, "Make a table").isVisible(), "also after a reload");

    // Walking out in the middle of a round, with a bet running.
    await b.goto(`${base}/${link}`);
    await button(b, "Sit down").click();
    await until(a, "the friend is back", () => game.view.value.players.length === 2);
    await a.evaluate(() => extras.propose(game.view.value.players[1].id, 10));
    await b.getByRole("alertdialog").getByRole("button", { name: "Passt" }).click();
    await until(a, "with a bet", () => extras.bets.value[0]?.status === "on");
    await act(a, "ready").click();
    await act(b, "ready").click();
    await until(
        b,
        "the round starts",
        () => game.view.value.phase === "playing" && !game.view.value.busy
    );
    await button(b, "Leave the table").click();
    ok(await b.getByText("your 15 chips are gone").isVisible(), "leaving says what it costs");
    await shot(b, "leaving");
    await button(b, "Stay").click();
    ok((await see(b)).phase === "playing", "and can be called off");
    await button(b, "Leave the table").click();
    await b.locator(".st-sure .go").click();
    await until(a, "bet and stake go to the one who stayed", () => {
        const { winner } = game.view.value;
        return winner && winner === game.me.value && extras.chips.value[winner] === 15;
    });
    ok(await button(b, "Make a table").isVisible(), "leaving a round leads back to the front door");
}

/** Links that are old, wrong or opened twice. */
async function links() {
    const a = await person("Mizzi", PHONE, "/?room=knodl-wotschen");
    ok(await a.getByText("That link has a typo.").isVisible(), "a link with a typo says so");
    await button(a, "Knödl-Watschn?").tap();
    ok((await a.getByLabel("or sit down at one").inputValue()) === "Knödl-Watschn", "and is corrected");
    const word = `/?room=${["alm", "kren", "radi", "speck"][Date.now() % 4]}-zniachtl`;
    await a.goto(base + word);
    await a.getByText("any more. Open it again?").waitFor({ timeout: 6000 });
    ok(true, "a table without anybody says so");
    await button(a, "Open it again").tap();
    await until(a, "and can be opened again", () => game.view.value.players.length === 1);
    const suggested = (await see(a)).players[0].name;
    ok(suggested, `one tap is enough, the name is made up: ${suggested}`);

    // The same link once more, in another tab of the same browser.
    const seat = (await see(a)).me,
        tab = await a.context().newPage();
    await tab.goto(base + word);
    await tab.waitForFunction(() => window.game);
    await until(tab, "the link opened twice leads back to the seat", s => game.me.value === s, seat);
    await a.getByText("You're sitting over there now.").waitFor({ timeout: 4000 });
    ok(true, "and the first tab knows");
    ok((await see(tab)).players.length === 1, "without a ghost at the table");
    await button(a, "Sit here again").tap();
    await until(a, "the seat comes back", s => game.me.value === s, seat);
    await tab.getByText("You're sitting over there now.").waitFor({ timeout: 4000 });
    const other = await a.context().newPage();
    await other.goto(`${base}${word}&guest`);
    await other.getByText(`${suggested} is there already`).waitFor({ timeout: 6000 });
    await button(other, "Sit down").click();
    await until(a, "two people can share a device", () => game.view.value.players.length === 2);

    // Where to play is up to everybody.
    await other.locator(".zu-place").click();
    await button(other, /^Riesenrad/).click();
    await until(a, "somebody picks a place", () => extras.place.value === "riesenrad");
    ok(await a.getByText("says: off to the Riesenrad").isVisible(), "and everybody hears who");
}

const t0 = Date.now();
await Promise.all(
    [friends, bots, goodbye, links].map(f =>
        f().catch(e => ok(false, `${f.name} stopped: ${e.message.split("\n").slice(0, 3).join(" ")}`))
    )
);
await browser.close();
console.log(bad ? `${bad} problems` : "all good", `${Math.round((Date.now() - t0) / 1000)}s`);
process.exit(bad ? 1 : 0);
