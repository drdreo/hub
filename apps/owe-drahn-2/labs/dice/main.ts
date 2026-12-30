import { pickTake, runLab } from "../../src/labs/lab.ts";
import { cupDice, larchWorld } from "./cup.ts";
import { squareWorld, trummDice } from "./trumm.ts";
import { boneDice, slateWorld } from "./bone.ts";

const takes = {
    a: () => runLab({ world: slateWorld(), dice: boneDice() }),
    b: () => runLab({ world: larchWorld(), dice: cupDice() }),
    c: () => runLab({ world: squareWorld(), dice: trummDice() })
};
pickTake<() => unknown>(takes)();
