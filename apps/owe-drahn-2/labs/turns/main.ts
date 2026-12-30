import { takeId, runLab } from "../../src/labs/lab.ts";
import type { Act } from "../../src/stage/act.ts";
import { drehtisch } from "./drehtisch.ts";
import { lichtkegel } from "./lichtkegel.ts";
import { finger } from "./finger.ts";
import { turnHud } from "./hud.ts";
import { carriedDie } from "./roll.ts";
import { Show } from "./show.ts";

const bare: Act = { name: "bare" };

function drehtischLab() {
    const take = drehtisch(),
        show = new Show(take);
    runLab({
        world: bare,
        seats: show,
        dice: carriedDie(show, () => take.plate, { rest: 3, post: 0.75 }),
        hud: turnHud(show)
    });
}
function lichtkegelLab() {
    const show = new Show(lichtkegel());
    runLab({ world: bare, seats: show, hud: turnHud(show) });
}
function fingerLab() {
    const take = finger(),
        show = new Show(take);
    runLab({
        world: bare,
        seats: show,
        dice: carriedDie(show, () => take.carrier, { rest: 3.75, post: 0.9 }),
        hud: turnHud(show)
    });
}
({ a: drehtischLab, b: lichtkegelLab, c: fingerLab })[takeId() as "a"]?.();
