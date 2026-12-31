/**
 * "Stammtisch": the first version made of what the game master kept.
 * World: stube a, standing still, with the count ring he liked in stube c. Throw: dice b. Lobby: drumherum a.
 * Controls, heckling and bets: drumherum c.
 */
import { createRoot } from "react-dom/client";
import { OWE_MIN } from "../../src/game/engine.ts";
import { mount, runLab, type LabOpts } from "../../src/labs/lab.ts";
import { Online, type TableExtras } from "../../src/net/extras.ts";
import { house, type House } from "../../src/places/house.ts";
import { placeOf } from "../../src/places/index.ts";
import plain from "../../src/places/plain.ts";
import type { Act } from "../../src/stage/act.ts";
import type { Director } from "../../src/stage/director.ts";
import { cupDice } from "../dice/cup.ts";
import { barflies } from "../drumherum/barflies.ts";
import { Local } from "../drumherum/extras.ts";
import { flings } from "../drumherum/flings.ts";
import { fonts, memory, query } from "../drumherum/shared.tsx";
import { Front, nameTags, newDesk, reporter, Table } from "../drumherum/zuaschaun.tsx";
import { App, FakeFriends, tablecloth } from "../drumherum/zuwabitten.tsx";
import { ARC, framing } from "./framing.ts";
import { Leave } from "./leave.tsx";
import { mats } from "./mats.ts";
import "./stammtisch.css";

// ?quick skips the home screen, for robots and screenshots.
const quick = query.has("quick") || query.has("idle");

export function table({ online = false } = {}) {
    fonts("Grenze+Gotisch:wght@500;700;900", "Grenze:ital,wght@0,500;0,700;1,500");
    if (online) onServer();
    else withBots();
}

function onServer() {
    let d: Director | undefined;
    const x = new Online(
        m => d?.receive(m),
        s => {
            // Stays until the line is back. Other errors go away by themselves.
            if (d) d.error.value = s === "retrying" ? "Lost the line. Trying again." : null;
        }
    );
    const { opts, world } = show(x);
    d = mount(opts);
    places(d, x, world);
    d.send = x.send;
    crowd(d);
    Object.assign(window, { game: d, extras: x, world });
}

function withBots() {
    // Friends arrive by themselves, unless the home screen is skipped.
    if (!query.has("bots")) {
        query.set("bots", quick ? "3" : "0");
        history.replaceState(null, "", `?${query}`);
    }
    const x = new Local(),
        { opts, world } = show(x, { extra: [barflies(x, () => lab)], friends: () => friends }),
        lab = runLab(opts);
    x.bind(lab);
    places(lab.d, x, world, query.get("seed") ?? String(Math.random()));
    // "You is dead" reads badly in the news.
    const me = lab.room.room.state.players[0];
    if (me) me.name = memory.get("name") ?? "Gustl";
    const friends = new FakeFriends(lab);
    Object.assign(lab, { x, friends, world });
    crowd(lab.d);
}

/** Everything on the screen, for either kind of table. */
function show(
    x: TableExtras,
    more: { extra?: Act[]; friends?: () => FakeFriends } = {}
): { opts: LabOpts; world: House } {
    const desk = newDesk(),
        cloth = tablecloth(),
        door = { leave() {} },
        air = document.createElement("div");
    air.className = "zs-air";
    const flying = flings(air, () => desk.floor - 24),
        world = house(plain);
    const opts: LabOpts = {
        world,
        dice: cupDice({ dim: world.dim, reach: 2.25, push: 1, framed: true }),
        seats: mats(),
        extra: [
            framing(() => desk),
            x.act,
            flying,
            nameTags(desk, flying, 1.35),
            reporter(desk, x),
            ...(more.extra ?? []),
            cloth.act
        ],
        hud: (d, el) => {
            el.classList.add("st");
            const layer = () => el.appendChild(document.createElement("div"));
            createRoot(layer()).render(
                <Table
                    {...{ d, x, desk }}
                    noLobby
                    pullUp
                />
            );
            el.append(air);
            createRoot(layer()).render(
                <App
                    d={d}
                    x={x}
                    quick={quick}
                    friends={more.friends}
                    door={door}
                    clothRef={e => (cloth.el = e)}
                    onOpen={() => (cloth.opened = Date.now())}
                />
            );
            // Made-up friends do not mind if you close the page.
            if (!more.friends) createRoot(layer()).render(<Leave {...{ d, x, door }} />);
            const top = layer();
            top.className = "st-top";
            createRoot(top).render(<Front {...{ d, x, desk }} />);
        }
    };
    return { opts, world };
}

/** Brings the table to where it plays, and moves on when somebody picks another place. */
function places(d: Director, x: TableExtras, world: House, name = "") {
    const el = document.querySelector<HTMLElement>(".st")!;
    let at = "";
    const go = () => {
        const v = d.view.value,
            table = new URLSearchParams(location.search).get("room") ?? name;
        // Nobody sits anywhere yet, or the round is on: then the table stays where it is.
        if (!table || (at && v.phase !== "lobby")) return;
        const // For checks and screenshots: ?place=club
            p = placeOf(query.get("place") ?? x.place.value, table, v.round);
        if (at === p.id) return;
        at = p.id;
        el.dataset.place = p.id;
        for (const [k, c] of Object.entries(p.colours)) el.style.setProperty(`--p-${k}`, c);
        // After a round the cloth has to come down first.
        if (d.stage.covered || !world.place()) void world.show(p.load);
        else setTimeout(() => void world.show(p.load), 700);
    };
    x.place.subscribe(go);
    d.view.subscribe(go);
    go();
}

/** The count grows with what is at stake, and a big table has less room for names. */
function crowd(d: Director) {
    d.view.subscribe(() => {
        const el = document.querySelector<HTMLElement>(".zs-count"),
            n = d.view.value.total;
        el?.style.setProperty("--count", String(Math.min(16, n)));
        el?.classList.toggle("hot", n >= OWE_MIN);
        const seats = d.view.value.players.length;
        el?.classList.toggle("crowd", seats > 6);
        // With many people only whoever matters right now gets a name. The rest show their die.
        document.querySelector(".st")?.classList.toggle("full", seats > (innerWidth < 760 ? ARC : 10));
    });
}
