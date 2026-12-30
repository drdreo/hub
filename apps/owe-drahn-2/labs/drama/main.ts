import { pickTake, runLab } from "../../src/labs/lab.ts";
import { takeDruck } from "./druck.ts";
import { takeGas } from "./gas.ts";
import { takeStille } from "./stille.ts";

runLab(pickTake({ a: takeDruck, b: takeStille, c: takeGas })());
