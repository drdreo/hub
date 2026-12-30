import { Vector3 } from "three";
import { LOOKS } from "../../src/acts/base/index.ts";
import { bustChance, canOwe } from "../../src/game/engine.ts";
import type { Director } from "../../src/stage/director.ts";
import type { Show } from "./show.ts";

const css = `
.t{position:absolute;inset:0;overflow:hidden;font:700 15px/1.1 "Bricolage Grotesque",system-ui,sans-serif;font-stretch:80%;color:#fff;user-select:none;-webkit-user-select:none}
.t button{font:inherit;font-stretch:inherit;color:inherit;border:0;margin:0;cursor:pointer;touch-action:none}
.t .count{position:absolute;left:18px;top:max(10px,env(safe-area-inset-top));font-size:84px;font-weight:800;line-height:.74;padding:12px 13px 14px 8px;border-radius:9px;background:#14130f;min-width:64px;text-align:center;letter-spacing:-.05em;font-variant-numeric:tabular-nums}
.t .who{position:absolute;left:18px;top:112px;font-size:21px;font-weight:800;max-width:46vw;padding:5px 10px 6px;border-radius:7px;color:#14130f}
.t .who:empty,.t .count:empty{display:none}
.t .tag{position:absolute;left:0;top:0;min-width:74px;padding:6px 9px 7px;background:#14130f;border-radius:7px;text-align:center;pointer-events:none;transition:background .12s,color .12s,opacity .2s,scale .18s cubic-bezier(.3,1.9,.5,1);will-change:translate}
.t .tag b{display:block;font-weight:800;font-size:15px;white-space:nowrap}
.t .pips{display:inline-flex;gap:3px;margin-top:5px;vertical-align:top}
.t .pips i{width:7px;height:7px;border-radius:50%;background:currentColor}
.t .pips i.x{opacity:.22}
.t .tag.dead{opacity:.5}.t .tag.dead b{text-decoration:line-through 2px}.t .tag.dead .pips{display:none}
.t .tag.up{background:var(--c);color:#14130f;scale:1.22;z-index:3}
.t .tag.can{pointer-events:auto;min-height:44px;outline:2px solid #fff}
.t .tag.aim{background:#fff;color:#14130f;outline:5px solid var(--c);scale:1.25;z-index:4}
.t .dock{position:absolute;left:0;right:0;bottom:0;padding:12px 14px max(14px,env(safe-area-inset-bottom));display:grid;justify-items:center;gap:9px;pointer-events:none}
.t .dock:before{content:"";position:absolute;left:0;right:0;bottom:0;height:0;background:var(--c);transition:height .16s cubic-bezier(.3,1.5,.5,1)}
.t .dock.on:before{height:calc(100% - 26px)}
.t .dock>*{position:relative}
.t .self{background:#14130f;border-radius:7px;padding:7px 12px 8px;display:flex;gap:10px;align-items:center;font-size:16px;font-weight:800}
.t .self .pips{margin:0}.t .self .pips i{width:10px;height:10px}
.t .dock.on .self{font-size:27px;padding:8px 16px 10px}
.t .act{display:none;gap:9px;justify-content:center;width:min(100%,430px)}
.t .dock.on .act,.t .dock.lobby .act{display:flex}
.t .act button{pointer-events:auto;min-height:54px;flex:1 1 0;padding:0 12px;border-radius:9px;background:#fff;color:#14130f;font-size:19px;font-weight:800}
.t .act button small{display:block;font-size:13px;font-weight:600;opacity:.72;margin-top:2px}
.t .act button:active{translate:0 2px}
.t .act button[data-act=owe]{background:#14130f;color:#fff}
.t .act button[hidden]{display:none}
.t .hint{color:#14130f;font-size:17px;font-weight:800;text-align:center}
.t .hint:empty{display:none}
.t .duel{position:absolute;left:0;right:0;top:33%;text-align:center;font-weight:800;font-size:min(27vw,190px);line-height:.8;letter-spacing:-.015em;color:#fff;opacity:0;pointer-events:none}
@media (max-width:520px){.t .count{font-size:72px}.t .who{top:102px;font-size:20px}.t .tag{min-width:62px;padding:5px 7px 6px}.t .tag b{font-size:14px}.t .pips i{width:6px;height:6px}}
`;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, into: HTMLElement) => {
    const e = into.appendChild(document.createElement(tag));
    e.className = cls;
    return e;
};
const pips = (n: number) =>
    Array.from({ length: 6 }, (_, i) => `<i class="${i < n ? "" : "x"}"></i>`).join("");
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

/** Name tags that sit on the players, and a dock that only rises when it's your go. */
export const turnHud = (show: Show) => (d: Director, host: HTMLElement) => {
    host.innerHTML = `<style>${css}</style>`;
    const root = el("div", "t", host),
        count = el("div", "count", root),
        who = el("div", "who", root),
        duel = el("div", "duel", root),
        dock = el("div", "dock", root),
        self = el("div", "self", dock),
        hint = el("div", "hint", dock),
        row = el("div", "act", dock),
        tags = new Map<string, HTMLButtonElement>(),
        v3 = new Vector3();
    duel.textContent = "Duell";
    const btn = (act: string, fn: () => void) => {
        const b = el("button", "", row);
        b.dataset.act = act;
        b.onclick = fn;
        return b;
    };
    const set = (e: HTMLElement, html: string) => {
        if (e.dataset.h !== html) e.innerHTML = e.dataset.h = html;
    };
    const ready = btn("ready", () =>
            d.send({ t: "ready", ready: !d.view.value.players.find(p => p.id === d.me.value)?.ready })
        ),
        roll = btn("roll", () => d.send({ t: "roll" })),
        owe = btn("owe", () => d.send({ t: "owe" }));

    const paint = () => {
        const v = d.view.value,
            me = d.me.value ?? "",
            I = v.players.find(p => p.id === me),
            mine = show.mine && !v.busy && !show.handing,
            play = v.phase === "playing",
            name = (id: string | null) =>
                id === me ? "you" : (v.players.find(p => p.id === id)?.name ?? "?");
        set(count, play ? String(show.count ?? v.total) : "");
        const up = v.players.find(p => p.id === v.turn),
            pick = show.picked;
        who.style.background = up ? LOOKS[up.look]! : "#fff";
        set(
            who,
            v.phase === "over"
                ? `${v.winner === me ? "You win" : `${esc(name(v.winner))} wins`}`
                : !play
                  ? ""
                  : pick
                    ? pick.known
                        ? `${pick.by === me ? "You" : esc(name(pick.by))} picked ${esc(name(pick.id))}`
                        : pick.by === me
                          ? "You pick"
                          : `${esc(name(pick.by))} picks`
                    : up?.id === me
                      ? "You"
                      : esc(up?.name ?? "")
        );
        for (const [id, t] of tags)
            if (!v.players.some(p => p.id === id)) {
                t.remove();
                tags.delete(id);
            }
        for (const p of v.players) {
            if (p.id === me) continue;
            let t = tags.get(p.id);
            if (!t) {
                tags.set(p.id, (t = el("button", "tag", root)));
                t.style.setProperty("--c", LOOKS[p.look]!);
                t.onclick = () => show.choose(p.id);
            }
            set(t, `<b>${esc(p.name)}</b><span class="pips">${pips(p.lives)}</span>`);
            const can = show.choosingMe && p.lives > 0;
            t.className = `tag${p.lives > 0 ? "" : " dead"}${play && v.turn === p.id ? " up" : ""}${
                can ? " can" : ""
            }${show.focus === p.id && show.choosing ? " aim" : ""}`;
            t.disabled = !can;
            if (can) t.dataset.act = "choose";
            else delete t.dataset.act;
        }
        const lobby = v.phase === "lobby";
        dock.className = `dock${mine ? " on" : ""}${lobby ? " lobby" : ""}`;
        dock.style.setProperty("--c", I ? LOOKS[I.look]! : "#fff");
        const pickedMe = pick && pick.id === me && pick.by !== me;
        set(
            self,
            I
                ? `<span>${
                      !mine
                          ? I.lives > 0
                              ? "You"
                              : "You're out"
                          : v.choosing
                            ? "Your call"
                            : pickedMe
                              ? `${esc(name(pick.by))} picked you`
                              : "Your turn"
                  }</span><span class="pips">${pips(I.lives)}</span>`
                : ""
        );
        set(hint, mine && v.choosing ? `Pick someone: ${show.take.verb}` : "");
        ready.hidden = !lobby;
        roll.hidden = owe.hidden = lobby;
        owe.hidden ||= v.choosing;
        set(ready, I?.ready ? "Waiting" : "Ready");
        const risk = Math.round(bustChance(v.total) * 100);
        set(
            roll,
            v.choosing ? "Roll it yourself" : `Roll<small>${risk ? `${risk}% you die` : "safe"}</small>`
        );
        set(owe, `Owe drahn<small>costs a life</small>`);
        roll.disabled = !mine;
        owe.disabled = !mine || !canOwe(v, me);
        owe.style.opacity = owe.disabled ? "0.35" : "1";
    };
    const place = () => {
        const w = root.clientWidth,
            h = root.clientHeight,
            floor = dock.offsetHeight * (dock.classList.contains("on") ? 1 : 0.55) + 24;
        // On a phone the tags are as wide as the players, so they go under their feet.
        const low = show.narrow ? -2.5 : -1.5;
        for (const [id, t] of tags) {
            const p = show.pawns.head(id, v3);
            // On the belly like a race number, but over the head for the far side, where the table hides bellies.
            p.y += low + (0.9 - low) * Math.min(1, Math.max(0, (-p.z - 2.4) / 1.8));
            p.project(d.stage.camera);
            const tw = t.offsetWidth * (/ (up|aim)/.test(t.className) ? 0.68 : 0.54),
                x = Math.max(tw, Math.min(w - tw, ((p.x + 1) / 2) * w)),
                y = Math.max(34, Math.min(h - floor, ((1 - p.y) / 2) * h));
            t.style.translate = `calc(${x.toFixed(1)}px - 50%) calc(${y.toFixed(1)}px - 50%)`;
        }
        const k = show.duelAt < 0 ? 9 : d.clock.t - show.duelAt;
        duel.style.opacity = k < 1.5 ? String(Math.min(1, k * 9, (1.5 - k) * 4)) : "0";
        duel.style.scale = show.still ? "1" : String(1 + 0.5 * Math.max(0, 1 - k * 5) ** 2 + k * 0.03);
    };
    // Driven by the show clock, so frame-exact captures match.
    show.draw = () => {
        paint();
        place();
    };
};
