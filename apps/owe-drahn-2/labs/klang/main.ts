import { runLab, takeId } from "../../src/labs/lab.ts";
import { klang } from "./api.ts";
import { klangDice } from "./dice.ts";
import { klangHud } from "./hud.ts";
import { chipSeats, mouthWorld, pumpWorld, stringWorld } from "./scene.ts";

const k = klang(["a", "b", "c"].includes(takeId()) ? takeId() : "a");
runLab({
    world: k.id === "b" ? pumpWorld(k) : k.id === "c" ? mouthWorld(k) : stringWorld(k),
    seats: k.id === "c" ? { name: "no-seats" } : chipSeats(k),
    dice: klangDice(k),
    extra: [k.act],
    hud: klangHud(k)
});
Object.assign(window, { klang: k });
