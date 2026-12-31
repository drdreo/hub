/**
 * "Stammtisch": the first version made of what the game master kept.
 * World: stube a, standing still, with the count ring he liked in stube c. Throw: dice b. Lobby: drumherum a.
 * Controls, heckling and bets: drumherum c.
 */
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { useCell } from "../../src/cell.ts";
import { nameTags, newDesk } from "../../src/hud/play/desk.ts";
import { Front } from "../../src/hud/play/paper.tsx";
import { Play } from "../../src/hud/play/play.tsx";
import { reporter } from "../../src/hud/play/reporter.ts";
import { SoundSwitch } from "../../src/hud/lobby/sound.tsx";
import { mount, runLab, type LabOpts } from "../../src/labs/lab.ts";
import { Online, type TableExtras } from "../../src/net/extras.ts";
import { moments } from "../../src/moments/index.ts";
import { house, type House } from "../../src/places/house.ts";
import { placeOf, roundOf } from "../../src/places/index.ts";
import plain from "../../src/places/plain.ts";
import type { Act } from "../../src/stage/act.ts";
import type { Director } from "../../src/stage/director.ts";
import { cupDice } from "../dice/cup.ts";
import { barflies } from "../drumherum/barflies.ts";
import { Local } from "../drumherum/extras.ts";
import { lookColour } from "../drumherum/faces.tsx";
import { flings } from "../drumherum/flings.ts";
import { memory, query } from "../drumherum/shared.tsx";
import "../drumherum/zuaschaun.css";
import { App, FakeFriends, tablecloth } from "../drumherum/zuwabitten.tsx";
import { faceSvg } from "./face-svg.tsx";
import { framing } from "./framing.ts";
import { Leave } from "./leave.tsx";
import { mats } from "./mats.ts";
import "./stammtisch.css";

// ?quick skips the home screen, for robots and screenshots.
const quick = query.has("quick") || query.has("idle");

export function table({ online = false } = {}) {
    if (online) onServer();
    else withBots();
}

function onServer() {
    let d: Director | undefined;
    const x = new Online(
        m => d?.receive(m),
        (s, why) => {
            // Stays until the line is back. Other errors go away by themselves.
            if (d) d.error.value = s === "retrying" ? (why ?? "Lost the line. Trying again.") : null;
        }
    );
    const { opts, world } = show(x);
    d = mount(opts);
    places(d, x, world);
    d.send = x.send;
    Object.assign(window, { game: d, extras: x, world });
}

function withBots() {
    // Friends arrive by themselves, unless the home screen is skipped.
    if (!query.has("bots")) {
        query.set("bots", quick ? "3" : "0");
        history.replaceState(null, "", `?${query}`);
    }
    const x = new Local(),
        code = query.get("seed") ?? String(Math.random()),
        { opts, world } = show(x, { extra: [barflies(x, () => lab)], friends: () => friends, code }),
        lab = runLab(opts);
    x.bind(lab);
    places(lab.d, x, world, code);
    // "You is dead" reads badly in the news.
    const me = lab.room.room.state.players[0];
    if (me) me.name = memory.get("name") ?? "Gustl";
    const friends = new FakeFriends(lab);
    Object.assign(lab, { x, friends, world });
}

/** Everything on the screen, for either kind of table. */
function show(
    x: TableExtras,
    more: { extra?: Act[]; friends?: () => FakeFriends; code?: string } = {}
): { opts: LabOpts; world: House } {
    const desk = newDesk(),
        cloth = tablecloth(),
        door = { leave() {} },
        air = document.createElement("div"),
        big = document.createElement("div");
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
            nameTags(desk, flying),
            reporter(desk, x),
            moments(big, { free: () => desk, face: faceSvg, colour: lookColour }),
            ...(more.extra ?? []),
            cloth.act
        ],
        hud: (d, el) => {
            el.classList.add("st");
            const layer = () => el.appendChild(document.createElement("div"));
            createRoot(layer()).render(
                <Play
                    {...{ d, x, desk }}
                    shown={world.shown}
                />
            );
            el.append(big, air);
            createRoot(layer()).render(
                <App
                    d={d}
                    x={x}
                    quick={quick}
                    friends={more.friends}
                    code={more.code}
                    door={door}
                    clothRef={e => (cloth.el = e)}
                    onOpen={() => (cloth.opened = Date.now())}
                />
            );
            createRoot(layer()).render(
                <Corner d={d}>
                    {/* Made-up friends do not mind if you close the page. */}
                    {!more.friends && <Leave {...{ d, x, door }} />}
                </Corner>
            );
            const top = layer();
            top.className = "st-top";
            createRoot(top).render(<Front {...{ d, x, desk }} />);
        }
    };
    return { opts, world };
}

/** Sound and the way out, during a round. The lobby has its own. */
function Corner({ d, children }: { d: Director; children: ReactNode }) {
    const lobby = useCell(d.view).phase === "lobby";
    return (
        <div className="st-out">
            {!lobby && <SoundSwitch />}
            {children}
        </div>
    );
}

/** Brings the table to where it plays, and moves on when somebody picks another place. */
function places(d: Director, x: TableExtras, world: House, name = "") {
    const el = document.querySelector<HTMLElement>(".st")!;
    let at = "",
        round = -1,
        /** The place did not load, so a plain table stands there. */ failed = false,
        later: ReturnType<typeof setTimeout> | undefined;
    const go = (again = false) => {
        const v = d.view.value,
            table = new URLSearchParams(location.search).get("room") ?? name;
        // Nobody sits anywhere yet, or the round is on: then the table stays where it is. A new round right after the
        // last one has no lobby in between, but it can be somewhere else.
        if (!table || (at && !again && v.phase !== "lobby" && v.round === round)) return;
        again ||= v.round !== round;
        round = v.round;
        const // For checks and screenshots: ?place=club
            p = placeOf(query.get("place") ?? x.place.value, table, roundOf(v));
        if (at === p.id && !(failed && again)) return;
        at = p.id;
        failed = false;
        const load = () =>
            p.load().catch((e: unknown) => {
                if (at === p.id) failed = true;
                throw e;
            });
        clearTimeout(later);
        el.dataset.place = p.id;
        for (const [k, c] of Object.entries(p.colours)) el.style.setProperty(`--p-${k}`, c);
        // Back in the lobby the cloth has to come down first. Straight into the next round the light goes out for it.
        if (d.stage.covered || !world.place() || v.phase !== "lobby") void world.show(load);
        else later = setTimeout(() => void world.show(load), 700);
    };
    x.place.subscribe(() => go());
    d.view.subscribe(() => go());
    addEventListener("online", () => failed && go(true));
    go();
}
