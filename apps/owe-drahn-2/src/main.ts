import { baseDice, baseSeats, baseWorld } from "./acts/base/index.ts";
import { baseHud } from "./hud/base.tsx";
import { onlineRoom } from "./net/client.ts";
import { Director } from "./stage/director.ts";

// Placeholder shell: straight into a room. The lobby comes from whichever prototype wins.
const q = new URLSearchParams(window.location.search);
const el = document.body.appendChild(document.createElement("div"));
el.style.cssText = "position:fixed;inset:0;overflow:hidden;background:#000";
const d = new Director(el, [baseWorld(), baseSeats(), baseDice()]);
const hud = el.appendChild(document.createElement("div"));
hud.style.cssText = "position:absolute;inset:0;pointer-events:none";
baseHud(d, hud);
const room = onlineRoom(q.get("room") ?? "stube", q.get("name") ?? "Gast", m => d.receive(m));
d.send = room.send;
Object.assign(window, { game: d });
