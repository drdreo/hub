/** Take c: the controls of the real game on a bare table. They live in src/hud/play. */
import { createRoot } from "react-dom/client";
import { Cell } from "../../src/cell.ts";
import { nameTags, newDesk } from "../../src/hud/play/desk.ts";
import { Front } from "../../src/hud/play/paper.tsx";
import { Play } from "../../src/hud/play/play.tsx";
import { reporter } from "../../src/hud/play/reporter.ts";
import { runLab } from "../../src/labs/lab.ts";
import type { Act } from "../../src/stage/act.ts";
import { barflies } from "./barflies.ts";
import { Local } from "./extras.ts";
import { flings } from "./flings.ts";
import { frame } from "./frame.ts";
import { fonts, memory } from "./shared.tsx";
import "./zuaschaun.css";

export { Slip } from "../../src/hud/play/slip.tsx";

/** This table has no ring that climbs, so the count is simply what the table says. */
function counter(shown: Cell<number>): Act {
    return {
        name: "counter",
        update(_dt, _t, ctx) {
            const n = ctx.view().total;
            if (n !== shown.value) shown.value = n;
        }
    };
}

export function start() {
    fonts("Grenze+Gotisch:wght@500;700;900", "Grenze:ital,wght@0,500;0,700;1,500");
    const x = new Local(),
        air = document.createElement("div"),
        desk = newDesk(),
        shown = new Cell(0),
        flying = flings(air, () => desk.floor - 24);
    air.className = "zs-air";
    // eslint-disable-next-line prefer-const
    let lab: ReturnType<typeof runLab>;
    lab = runLab({
        extra: [
            frame(),
            x.act,
            flying,
            nameTags(desk, flying, 2.1),
            reporter(desk, x),
            barflies(x, () => lab),
            counter(shown)
        ],
        hud: (d, el) => {
            const layer = () => el.appendChild(document.createElement("div"));
            createRoot(layer()).render(
                <Play
                    {...{ d, x, desk, shown }}
                    lobby
                />
            );
            el.append(air);
            createRoot(layer()).render(<Front {...{ d, x, desk }} />);
        }
    });
    x.bind(lab);
    // "You survives" reads badly in print, so the paper needs a name.
    const me = lab.room.room.state.players[0];
    if (me) me.name = memory.get("name") ?? "Gustl";
    Object.assign(lab, { x, desk });
}
