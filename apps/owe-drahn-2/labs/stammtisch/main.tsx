/**
 * "Stammtisch": the first version made of what the game master kept.
 * World: stube a, standing still, with the count ring he liked in stube c. Throw: dice b. Lobby: drumherum a.
 * Controls, heckling and bets: drumherum c.
 */
import { createRoot } from "react-dom/client";
import { OWE_MIN } from "../../src/game/engine.ts";
import { runLab } from "../../src/labs/lab.ts";
import { cupDice } from "../dice/cup.ts";
import { barflies } from "../drumherum/barflies.ts";
import { Local } from "../drumherum/extras.ts";
import { flings } from "../drumherum/flings.ts";
import { fonts, memory, query } from "../drumherum/shared.tsx";
import { Front, nameTags, newDesk, reporter, Table } from "../drumherum/zuaschaun.tsx";
import { App, FakeFriends, tablecloth } from "../drumherum/zuwabitten.tsx";
import { spindel } from "../stube/spindel.ts";
import { ARC, framing } from "./framing.ts";
import { mats } from "./mats.ts";
import "./stammtisch.css";

fonts("Grenze+Gotisch:wght@500;700;900", "Grenze:ital,wght@0,500;0,700;1,500");
// ?quick skips the home screen, for robots and screenshots. Friends arrive by themselves otherwise.
const quick = query.has("quick") || query.has("idle");
if (!query.has("bots")) {
    query.set("bots", quick ? "3" : "0");
    history.replaceState(null, "", `?${query}`);
}
const x = new Local(),
    desk = newDesk(),
    cloth = tablecloth(),
    air = document.createElement("div");
air.className = "zs-air";
const flying = flings(air, () => desk.floor - 24),
    world = spindel({ still: true, framed: true });

const lab = runLab({
    world,
    dice: cupDice({ dim: world.dim, reach: 2.25, push: 0.15, framed: true }),
    seats: mats(),
    extra: [
        framing(() => desk),
        x.act,
        flying,
        nameTags(desk, flying, 1.35),
        reporter(desk, x),
        barflies(x, () => lab),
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
                friends={() => friends}
                clothRef={e => (cloth.el = e)}
                onOpen={() => (cloth.opened = Date.now())}
            />
        );
        const top = layer();
        top.className = "st-top";
        createRoot(top).render(<Front {...{ d, x, desk }} />);
    }
});
x.bind(lab);
// "You is dead" reads badly in the news.
const me = lab.room.room.state.players[0];
if (me) me.name = memory.get("name") ?? "Gustl";
const friends = new FakeFriends(lab);
Object.assign(lab, { x, friends, desk });
lab.d.view.subscribe(() => {
    const el = document.querySelector<HTMLElement>(".zs-count"),
        n = lab.d.view.value.total;
    el?.style.setProperty("--count", String(Math.min(16, n)));
    el?.classList.toggle("hot", n >= OWE_MIN);
    const seats = lab.d.view.value.players.length;
    el?.classList.toggle("crowd", seats > 6);
    // With many people only whoever matters right now gets a name. The rest show their die.
    document.querySelector(".st")?.classList.toggle("full", seats > (innerWidth < 760 ? ARC : 10));
    // Posed screenshots start mid-game: no cloth on the table.
    if (cloth.el && query.has("idle"))
        cloth.el.style.visibility = lab.d.view.value.phase === "lobby" ? "" : "hidden";
});
