import { baseDice, baseSeats, baseWorld } from "../acts/base/index.ts";
import { baseHud } from "../hud/base.tsx";
import { localRoom } from "../net/client.ts";
import { RoomCore, type Rules } from "../net/room.ts";
import type { Act } from "../stage/act.ts";
import { Director } from "../stage/director.ts";

export interface LabOpts {
    world?: Act;
    dice?: Act;
    seats?: Act;
    /** Everything else, in order. */ extra?: Act[];
    /** Play by other rules. */ rules?: Rules;
    hud?: ((d: Director, el: HTMLElement) => void) | null;
}
/** Put a stage and its HUD on the page. Nobody plays on it yet. */
export function mount(o: LabOpts): Director {
    const q = new URLSearchParams(window.location.search),
        el = document.body.appendChild(document.createElement("div"));
    // clip, not hidden: tapping something half covered would scroll a hidden overflow, and the table with it.
    el.style.cssText = "position:fixed;inset:0;overflow:clip;background:#000";
    document.body.style.margin = "0";
    const acts = [
        o.world ?? baseWorld(),
        o.seats ?? baseSeats(),
        o.dice ?? baseDice(),
        ...(o.extra ?? [])
    ];
    const d = new Director(el, acts, {
        quality: q.has("low") ? "low" : q.has("high") ? "high" : undefined,
        manual: q.has("manual")
    });
    if (o.hud !== null) {
        const h = el.appendChild(document.createElement("div"));
        h.style.cssText = "position:absolute;inset:0;pointer-events:none";
        (o.hud ?? baseHud)(d, h);
    }
    return d;
}
/**
 * Boot an experiment against a local table with bots. URL flags:
 *   ?auto    bots play every seat     ?bots=5   number of bots     ?seed=7  repeatable dice
 *   ?idle    no game runs, trigger moments yourself with lab.fire(...)
 *   ?manual  the clock only moves when something calls lab.step(ms): used for frame-exact screenshots
 *   ?fast=4  fast-forward, so a robot can finish a whole round quickly
 *   ?v=b     which take to show, see takeId()
 *   ?low     phone quality tier. Without it the device decides, ?high turns everything on
 */
export function runLab(o: LabOpts) {
    const q = new URLSearchParams(window.location.search),
        d = mount(o);
    d.clock.rate = RoomCore.rate = Number(q.get("fast") ?? 1);
    const room = localRoom("You", m => d.receive(m), {
        bots: Number(q.get("bots") ?? 3),
        seed: q.has("seed") ? Number(q.get("seed")) : undefined,
        autoplay: q.has("auto") && !q.has("idle"),
        rules: o.rules
    });
    d.send = room.send;
    const lab = {
        d,
        room,
        fire: d.fire.bind(d),
        /** Advance the show by ms in 60 fps steps; only the last frame is drawn. */
        async step(ms: number) {
            const render = d.stage.composer.render,
                n = Math.max(1, Math.round(ms / (1000 / 60)));
            for (let i = 0; i < n; i++) {
                d.stage.composer.render = i === n - 1 ? render.bind(d.stage.composer) : () => {};
                d.frame(1 / 60);
                await Promise.resolve();
                await new Promise(r => {
                    const c = new MessageChannel();
                    c.port1.onmessage = r;
                    c.port2.postMessage(0);
                });
            }
            d.stage.composer.render = render;
        },
        /** Set the table to any moment, e.g. lab.pose({ phase: 'playing', turn: 'me', total: 13 }). */
        pose(p: object) {
            room.close();
            const state = { ...room.room.state, ...p };
            d.receive({ t: "welcome", you: "me", state });
        }
    };
    (window as any).lab = lab;
    return lab;
}

/** Which take of this lab to show: ?v=a (default), b, c... In the published gallery each take has its own page. */
export const takeId = (): string =>
    (window as any).__take ?? new URLSearchParams(window.location.search).get("v") ?? "a";

/** The take to show, or `a` for an unknown id. Compares own keys only, so ?v=toString finds nothing. */
export const pickTake = <T>(takes: { a: T } & Record<string, T>): T => {
    const id = takeId();
    return Object.entries(takes).find(([key]) => key === id)?.[1] ?? takes.a;
};
