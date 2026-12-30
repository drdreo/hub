import { runLab, takeId, type LabOpts } from "../../src/labs/lab.ts";
import { takeDruck } from "./druck.ts";
import { takeGas } from "./gas.ts";
import { takeStille } from "./stille.ts";

const takes: Record<string, () => LabOpts> = { a: takeDruck, b: takeStille, c: takeGas };
runLab((takes[takeId()] ?? takeDruck)());
