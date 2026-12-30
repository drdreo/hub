import { runLab, takeId } from "../../src/labs/lab.ts";
import { drehscheibe, drehscheibeHud } from "./drehscheibe.ts";
import { laut, lautHud } from "./laut.ts";
import { plakat, plakatHud } from "./plakat.ts";
import { hud } from "./kit.ts";

const nix = { name: "no-world" };
const takes = {
    a: () => runLab({ world: nix, extra: [plakat()], hud: hud(plakatHud) }),
    b: () => runLab({ world: nix, extra: [drehscheibe()], hud: hud(drehscheibeHud) }),
    c: () => runLab({ world: nix, extra: [laut()], hud: hud(lautHud) })
};
(takes[takeId() as keyof typeof takes] ?? takes.a)();
