/** What the screen knows beyond the table, shared by the controls, the camera and the things that fly around. */
import { useEffect, useState } from "react";
import { Vector3 } from "three";
import type { Recap } from "../../../labs/drumherum/recap.ts";
import type { flings } from "../../../labs/drumherum/flings.ts";
import { Cell } from "../../cell.ts";
import { RING } from "../../places/ring.ts";
import type { Act, Ctx } from "../../stage/act.ts";
import type { Bill } from "./rules.ts";
import { arrange, type Box, type Oval } from "./seats.ts";

/**
 * stack: held upright, controls at the bottom. side: a phone on its side, one narrow column at the right.
 * desk: a computer, controls at the right and everybody's standing at the left.
 */
export type Layout = "stack" | "side" | "desk";
export const STACK = "(orientation: portrait)",
    SIDE = "(orientation: landscape) and (max-height: 560px)";
export const layout = (): Layout =>
    matchMedia(STACK).matches ? "stack" : matchMedia(SIDE).matches ? "side" : "desk";
export function useLayout(): Layout {
    const [now, set] = useState(layout);
    useEffect(() => {
        const all = [matchMedia(STACK), matchMedia(SIDE)],
            f = () => set(layout());
        for (const m of all) m.addEventListener("change", f);
        return () => {
            for (const m of all) m.removeEventListener("change", f);
        };
    }, []);
    return now;
}
/** Up to this many, everybody's name fits over their seat on a phone. */
const TAGGED = 6;
/** With more people names leave the table: into the strip above the controls, or the list at the left. */
export const tagged = (players: number, at: Layout) => players <= (at === "desk" ? 10 : TAGGED);

/** What the dead and the watchers bet their honour on: does this roll kill? */
export interface Calls {
    /** For the roll that comes next. */ now: "lives" | "dies" | null;
    right: number;
    all: number;
}
export interface Paper extends Recap {
    /** Mine, if I was there from the start. */ bill: Bill | null;
    /** Other people's bets. */ gossip: string[];
}
export interface Desk {
    news: Cell<string>;
    paper: Cell<Paper | null>;
    stamp: Cell<{ n: number; why: string; key: number } | null>;
    /** The one whose turn it is has done something, so nothing calls them any more. */ moved: Cell<boolean>;
    calls: Cell<Calls>;
    /** What happened while this phone was away. */ missed: Cell<string>;
    tags: Map<string, HTMLElement>;
    /** Where the controls begin: nothing on the table may hide below or behind them. */
    floor: number;
    right: number;
    /** What the list at the left takes. */ left: number;
}
export const newDesk = (): Desk => ({
    news: new Cell(""),
    paper: new Cell<Paper | null>(null),
    stamp: new Cell<{ n: number; why: string; key: number } | null>(null),
    moved: new Cell(false),
    calls: new Cell<Calls>({ now: null, right: 0, all: 0 }),
    missed: new Cell(""),
    tags: new Map(),
    floor: 1e4,
    right: 1e4,
    left: 0
});

const dot = new Vector3();
/** Where the numbers are on the screen. A circle seen from straight in front is an oval that lies flat. */
export function ringOnScreen({ stage: { camera, el } }: Ctx, left = 0): Oval {
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < 48; i++) {
        const a = (i / 24) * Math.PI;
        dot.set(Math.cos(a) * RING.out, 0, Math.sin(a) * RING.out).project(camera);
        const x = ((dot.x + 1) / 2) * el.clientWidth - left,
            y = ((1 - dot.y) / 2) * el.clientHeight;
        [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
    }
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, a: (x1 - x0) / 2, b: (y1 - y0) / 2 };
}

/** Keeps the name tags over their seats, apart from each other, and off the count and the way out. */
export function nameTags(desk: Desk, flying: ReturnType<typeof flings>, height = 1.35): Act {
    const now = new Map<HTMLElement, { x: number; y: number }>();
    let key = "",
        looked = 0,
        goal: Box[] = [];
    return {
        name: "tags",
        update(dt, _t, ctx) {
            const els = [...desk.tags];
            for (const el of now.keys()) if (!el.isConnected) now.delete(el);
            if (!els.length) return;
            const W = Math.min(ctx.stage.el.clientWidth, desk.right) - desk.left,
                turn = ctx.view().turn,
                names = els.map(([id, el]) => {
                    const p = flying.point(id, ctx, height);
                    return {
                        x: Math.round(p.x - desk.left),
                        y: Math.round(p.y),
                        w: el.offsetWidth,
                        h: el.offsetHeight,
                        first: id === turn
                    };
                }),
                next = JSON.stringify([W, names]);
            // While the camera moves, every frame is different. Looking a few times on the way is enough.
            if (next !== key && (goal.length !== els.length || performance.now() - looked > 150)) {
                key = next;
                looked = performance.now();
                const taken = [...document.querySelectorAll<HTMLElement>(".pl-count, .st-out")].map(
                        e => {
                            const r = e.getBoundingClientRect();
                            return { x: r.x - desk.left, y: r.y, w: r.width, h: r.height };
                        }
                    ),
                    pictures = els.map(([id]) => {
                        const a = flying.point(id, ctx, 1),
                            b = flying.point(id, ctx, -0.7),
                            h = b.y - a.y;
                        return { x: a.x - desk.left - h * 0.75, y: a.y, w: h * 1.5, h };
                    });
                goal = arrange(names, W, taken, pictures, ringOnScreen(ctx, desk.left));
            }
            for (const [i, [, el]] of els.entries()) {
                const to = goal[i]!,
                    at = now.get(el) ?? { x: to.x, y: to.y },
                    k = Math.min(1, dt * 14);
                at.x += (to.x - at.x) * k;
                at.y += (to.y - at.y) * k;
                now.set(el, at);
                el.style.transform = `translate(${(at.x + desk.left).toFixed(1)}px,${at.y.toFixed(1)}px)`;
            }
        }
    };
}
