import { Vector3 } from "three";
import type { Act, Ctx } from "../../src/stage/act.ts";
import { STRIKES, strike } from "../../src/stage/audio.ts";
import { ease } from "../../src/stage/clock.ts";
import { lookColour } from "./faces.tsx";
import { buzz, calm } from "./shared.tsx";

/** What you can say, and what it means. */
export const SAY: Record<string, readonly [string, string]> = {
    trau: ["Trau di!", "go on, dare"],
    owe: ["Drah owe!", "turn it down"],
    geh: ["Geh bitte!", "oh, come on"],
    nix: ["Des wird nix", "ends badly"],
    oida: ["Oida!", "dude!"],
    baba: ["Baba!", "bye-bye"],
    kumm: ["Kumm oba!", "join us below"],
    feig: ["Feigling!", "coward"],
    glick: ["So a Glick!", "pure luck"],
    dank: ["Na, dank da sche", "oh, thanks a lot"],
    mahl: ["Mahlzeit!", "that's that, then"]
};
export type Thing = "tomato" | "knodl" | "rose";
const svg = (body: string) =>
    `<svg viewBox="-50 -50 100 100" stroke="#17120f" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
export const THINGS: Record<Thing, { name: string; air: string; hit: string }> = {
    tomato: {
        name: "Tomato",
        air: svg(
            `<circle r="34" cy="4" fill="#e5331f"/><path d="M0-22-20-34-6-32 0-46 6-32 20-34Z" fill="#1f8a45"/>`
        ),
        hit: svg(
            `<path d="M-6-44C4-30 10-34 22-38 18-24 28-18 46-16 32-6 34 4 44 18 28 16 22 22 24 42 10 30 2 32-8 46-10 30-20 24-40 32-30 16-32 8-48 0-30-6-26-14-34-34-18-26-10-30-6-44Z" fill="#e5331f"/><g fill="#ffd9a0" stroke="none"><circle r="4" cx="-8" cy="-6"/><circle r="4" cx="12" cy="4"/><circle r="4" cx="-4" cy="14"/></g>`
        )
    },
    knodl: {
        name: "Knödl",
        air: svg(
            `<circle r="36" fill="#f8e7bd"/><g fill="#1f8a45" stroke="none"><circle r="4" cx="-14" cy="-10"/><circle r="3" cx="10" cy="-18"/><circle r="4" cx="16" cy="10"/><circle r="3" cx="-8" cy="16"/></g>`
        ),
        hit: svg(
            `<ellipse rx="42" ry="24" cy="14" fill="#f8e7bd"/><path d="M-44-20l-4-16M0-30v-18M44-20l4-16" fill="none"/>`
        )
    },
    rose: {
        name: "Rose",
        air: svg(
            `<path d="M4 0 14 44M10 24q16-12 22 0-12 10-22 0" fill="#1f8a45"/><circle r="22" cy="-18" fill="#e5331f"/><path d="M-10-20q10-14 20 0t-14 6" fill="none"/>`
        ),
        hit: svg(
            `<g transform="rotate(76)"><path d="M4 0 14 44M10 24q16-12 22 0-12 10-22 0" fill="#1f8a45"/><circle r="22" cy="-18" fill="#e5331f"/><path d="M-10-20q10-14 20 0t-14 6" fill="none"/></g>`
        )
    }
};

interface Fling {
    el: HTMLElement;
    from: string;
    to: string | null;
    born: number;
    thing: Thing | null;
    tilt: number;
    landed: boolean;
    lane: number;
    /** How far it slid from where it hit, to leave the count and the cup in sight. */ slid: Point;
}
/** What each thing sounds like when it hits. A remark is a fist on the table. */
const HITS: Record<Thing | "say", (pan: number) => void> = {
    tomato: pan => strike(STRIKES.splat, 0.9, pan),
    knodl: pan => strike(STRIKES.thud, 1, pan),
    rose: pan => strike(STRIKES.rustle, 0.8, pan),
    say: pan => {
        strike(STRIKES.wood, 0.9, pan);
        strike(STRIKES.thud, 0.45, pan);
    }
};
const KEEP = ".zs-count, .pl-count, .pl-sheet, [data-keep]";
const FLY = 0.62,
    STAY = 2.1;

/** Remarks and vegetables, thrown from seat to seat. Runs on the show clock, listens to `signal`. */
export function flings(
    layer: HTMLElement,
    floor: () => number
): Act & { point(id: string, c: Ctx, h?: number): Point } {
    const live: Fling[] = [],
        v = new Vector3();
    let n = 0;
    const point = (id: string, ctx: Ctx, h = 1.1): Point => {
        const { el, camera } = ctx.stage;
        v.copy(ctx.seat(id).pos).setY(h).project(camera);
        return {
            x: ((v.x + 1) / 2) * el.clientWidth,
            y: Math.min(floor(), ((1 - v.y) / 2) * el.clientHeight)
        };
    };
    /** Where it hits: the picture on somebody's mat, and for me the front edge of the table. */
    const aim = (id: string, ctx: Ctx, lane: number): Point => {
        const { el, camera } = ctx.stage,
            mats = ctx.shared.mats as
                { at(id: string): Vector3 | null; hop(id: string, power?: number): void } | undefined;
        if (id === ctx.me()) v.set([-1.5, 1.4, -0.2, 2.6][lane]!, -0.2, 5.3);
        else v.copy(mats?.at(id) ?? ctx.seat(id).pos.setY(1.1));
        v.project(camera);
        return { x: ((v.x + 1) / 2) * el.clientWidth, y: ((1 - v.y) / 2) * el.clientHeight };
    };
    /** The cup on the screen, roughly. */
    const cupBox = (ctx: Ctx) => {
        const at = (ctx.shared.cup as { group: { position: Vector3 } } | undefined)?.group.position;
        if (!at) return null;
        const { el, camera } = ctx.stage,
            [x, y] = [-1.3, 1.3].map(dx =>
                v
                    .set(at.x + dx, at.y - (dx > 0 ? 2.1 : 0), at.z)
                    .project(camera)
                    .toArray()
            ) as unknown as [number[], number[]],
            px = (n: number) => ((n + 1) / 2) * el.clientWidth,
            py = (n: number) => ((1 - n) / 2) * el.clientHeight;
        return { left: px(x[0]!), right: px(y[0]!), top: py(x[1]!) - 12, bottom: py(y[1]!) + 8 };
    };
    /** The smallest step aside after which it covers nothing that matters. */
    const makeRoom = (f: Fling, p: Point, W: number, ctx: Ctx): Point => {
        const w = f.el.offsetWidth / 2 + 5,
            h = f.el.offsetHeight / 2 + 5,
            never = [...document.querySelectorAll(KEEP)].map(e => e.getBoundingClientRect()),
            cup = cupBox(ctx),
            over = (r: Box, x: number, y: number) =>
                (Math.max(0, Math.min(r.right, x + w) - Math.max(r.left, x - w)) *
                    Math.max(0, Math.min(r.bottom, y + h) - Math.max(r.top, y - h))) /
                (4 * w * h);
        let best = { x: 0, y: 0 },
            least = Infinity;
        for (let dx = -140; dx <= 140; dx += 20)
            for (let dy = -100; dy <= 100; dy += 20) {
                const [x, y] = [p.x + dx, p.y + dy];
                if ((dx || dy) && (x < w || x > W - w || y < h || y > floor() + 24 - h)) continue;
                const cost =
                    never.reduce((n, r) => n + over(r, x, y), 0) * 900 +
                    (cup ? over(cup, x, y) * 260 : 0) +
                    Math.hypot(dx, dy * 1.3);
                if (cost < least) [least, best] = [cost, { x: dx, y: dy }];
            }
        return best;
    };
    const drop = (f: Fling) => {
        f.el.remove();
        live.splice(live.indexOf(f), 1);
    };
    return {
        name: "flings",
        point,
        signal(from, kind, data, ctx) {
            const { k, to } = (data ?? {}) as { k?: string; to?: string },
                players = ctx.view().players,
                who = players.find(p => p.id === from);
            const say = kind === "say" ? SAY[k ?? ""] : undefined,
                thing = kind === "toss" && k && k in THINGS ? (k as Thing) : null;
            if (!who || (!say && !thing)) return;
            const el = document.createElement("div");
            el.className = say ? "zs-fling say" : "zs-fling toss";
            if (say) {
                // From other people's browsers: only our own words get in, by key.
                const b = document.createElement("b"),
                    i = document.createElement("i");
                b.textContent = say[0];
                i.textContent = `${who.name}: ${say[1]}`;
                el.append(b, i);
                el.style.setProperty("--look", lookColour(who.look));
                el.dataset["cut"] = String(n % 3);
            } else el.innerHTML = THINGS[thing!].air;
            el.style.opacity = "0";
            layer.append(el);
            const target = to && to !== from && players.some(p => p.id === to) ? to : null;
            const taken = live.filter(f => !f.thing && f.to === target && (target || f.from === from)),
                lane = thing ? n % 4 : ([0, 1, 2].find(l => !taken.some(f => f.lane === l)) ?? 0);
            // No room left: the new one goes over the oldest.
            if (say) for (const f of taken) if (f.lane === lane) drop(f);
            strike(STRIKES.whoosh, thing ? 0.4 : 0.2, ctx.seat(from).pos.x / 6);
            live.push({
                el,
                from,
                to: target,
                born: ctx.clock.t,
                thing,
                tilt: ((n++ * 47) % 13) - 6,
                landed: false,
                lane,
                slid: { x: 0, y: 0 }
            });
            if (live.length > 7) drop(live[0]!);
        },
        update(_dt, t, ctx) {
            const W = ctx.stage.el.clientWidth,
                still = calm();
            for (const f of [...live]) {
                const age = t - f.born,
                    fly = still ? 0.001 : FLY;
                if (age > fly + STAY) {
                    drop(f);
                    continue;
                }
                const a = point(f.from, ctx),
                    b = f.to ? aim(f.to, ctx, f.lane) : { x: a.x, y: a.y - 40 },
                    k = Math.min(1, age / fly),
                    e = ease.inOut(k) * 0.5 + k * 0.5;
                let x = a.x + (b.x - a.x) * e,
                    y = a.y + (b.y - a.y) * e - Math.sin(k * Math.PI) * 90,
                    s = 0.5 + 0.5 * k,
                    r = f.tilt;
                const hits = k >= 1 && !f.landed;
                if (f.thing) r += (1 - k) * 540;
                else {
                    r += (1 - k) * (b.x > a.x ? -28 : 28);
                    // On me they lie side by side, everywhere else they pile up.
                    if (f.to !== ctx.me()) y -= k * (f.to ? f.lane * 38 : 34 + f.lane * 46);
                }
                if (hits) {
                    f.landed = true;
                    if (f.thing) f.el.innerHTML = THINGS[f.thing].hit;
                    HITS[f.thing ?? "say"](((b.x / W) * 2 - 1) * 0.7);
                    if (f.to && f.thing !== "rose")
                        (ctx.shared.mats as { hop?(id: string, p: number): void } | undefined)?.hop?.(
                            f.to,
                            f.thing ? 2.6 : 1.4
                        );
                    if (f.to && f.to === ctx.me())
                        buzz(f.thing === "rose" ? 15 : f.thing ? [30, 30, 70] : 35);
                }
                const since = age - fly;
                if (since > 0) {
                    s = 1 + Math.exp(-since * 14) * 0.45;
                    if (f.thing === "tomato") y += Math.max(0, since - 0.5) * 22;
                    if (f.thing === "knodl")
                        y -= Math.abs(Math.sin(since * 7)) * 40 * Math.exp(-since * 3);
                }
                const half = f.el.offsetWidth / 2 + 6,
                    tall = f.el.offsetHeight / 2 + 6;
                x = Math.min(W - half, Math.max(half, x));
                y = Math.min(floor() + 24 - tall, Math.max(tall, y));
                if (hits) f.slid = makeRoom(f, { x, y }, W, ctx);
                x += f.slid.x;
                y += f.slid.y;
                f.el.style.opacity = String(Math.min(1, (fly + STAY - age) * 5));
                f.el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) rotate(${r}deg) scale(${s})`;
            }
        }
    };
}
type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
export interface Point {
    x: number;
    y: number;
}
