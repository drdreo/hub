import { runLab, takeId } from "../../src/labs/lab.ts";
import { baseHud } from "../../src/hud/base.tsx";
import { drehwerk } from "./drehwerk.ts";
import { nachtruhe } from "./nachtruhe.ts";
import { spindel } from "./spindel.ts";

const v = takeId();
const world = v === "c" ? nachtruhe() : v === "b" ? drehwerk() : spindel();
// The world has to carry the count alone, so the plain HUD's big number is off. ?hud brings it back.
const q = new URLSearchParams(location.search);
runLab({
    world,
    hud: q.has("nohud")
        ? null
        : (d, el) => {
              baseHud(d, el);
              if (!q.has("hud"))
                  document.head.append(
                      Object.assign(document.createElement("style"), {
                          textContent: ".bh .n{display:none}"
                      })
                  );
          }
});
