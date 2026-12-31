/**
 * The big moments: what a whole table should shout about. Printed cards on a layer of their own, above the name tags and
 * below the paper, plus the sounds and buzzes that go with them. Everything runs on the show clock.
 */
import { Vector3 } from "three";
import { LIMIT, player } from "../game/engine.ts";
import { calm, clamp, mix } from "../places/kit.ts";
import { RING } from "../places/ring.ts";
import type { Act, Ctx } from "../stage/act.ts";
import { STRIKES, strike } from "../stage/audio.ts";
import { ease } from "../stage/clock.ts";
import { awake } from "./awake.ts";
import { arrive, BEATS } from "./beats.ts";
import { buzz, call, knuckles } from "./call.ts";
import { HAND } from "./hand.ts";
import { happened, once } from "./once.ts";
import { obituary, onlyAThree } from "./words.ts";
import "./moments.css";

interface P2 {
    x: number;
    y: number;
}
interface Host {
    /** px of the picture that no controls cover. */ free(): { right: number; floor: number };
    /** A face as an svg, printed without its disc. */ face(look: number, dead: boolean): string;
    colour(look: number): string;
}
/** Something printed that comes, stays and goes. */
interface Card {
    el: HTMLElement | SVGElement;
    /** Only one of each kind at a time. */ kind: string;
    born: number;
    /** ms */ life: number;
    draw(ms: number, left: number): void;
}
interface Handles {
    mats?: { at(id: string): Vector3 | null; hop(id: string, power?: number): void };
    cup?: { group: { position: Vector3 }; demo(ms: number): Promise<void>; taken(): boolean };
    die?: { position: Vector3 };
}

const make = (cls: string, parent?: Element) => {
    const el = document.createElement("div");
    el.className = cls;
    parent?.append(el);
    return el;
};
const line = (tag: string, text: string, parent: Element) => {
    const el = document.createElement(tag);
    // Names come from other people.
    el.textContent = text;
    parent.append(el);
    return el;
};
const NS = "http://www.w3.org/2000/svg",
    CROSS = `<svg viewBox="0 0 40 56" aria-hidden="true"><path d="M15 2h10l-2 13 15-2v10l-15-2 2 33H15l2-33-15 2V13l15 2Z"/></svg>`;

export function moments(layer: HTMLElement, host: Host): Act {
    layer.className = "om";
    layer.setAttribute("aria-hidden", "true");
    const cards = new Set<Card>(),
        v = new Vector3(),
        mine = call();
    let wake: ReturnType<typeof awake> | undefined,
        heard = -9,
        /** When to show how the cup works. */ lesson: number | null = null;
    const of = (ctx: Ctx) => ctx.shared as Handles,
        area = (ctx: Ctx) => {
            const f = host.free(),
                { clientWidth: w, clientHeight: h } = ctx.stage.el;
            return { w: Math.min(w, Math.max(240, f.right)), h: Math.min(h, Math.max(200, f.floor)) };
        },
        see = (ctx: Ctx, x: number, y: number, z: number): P2 => {
            const { el, camera } = ctx.stage;
            v.set(x, y, z).project(camera);
            return {
                x: ((v.x + 1) / 2) * el.clientWidth,
                y: ((1 - v.y) / 2) * el.clientHeight
            };
        },
        /** Somebody's picture. Mine is hidden behind the controls, so for me it is the edge of the table. */
        spot = (ctx: Ctx, id: string): P2 => {
            if (id === ctx.me()) return see(ctx, 0, 0, 4.3);
            const p = of(ctx).mats?.at(id) ?? ctx.seat(id).pos;
            return see(ctx, p.x, p.y, p.z);
        };
    const drop = (c: Card) => {
            c.el.remove();
            cards.delete(c);
        },
        clear = (...kinds: string[]) => {
            for (const c of [...cards]) if (!kinds.length || kinds.includes(c.kind)) drop(c);
        },
        show = (
            ctx: Ctx,
            kind: string,
            el: Card["el"],
            life: number,
            draw: Card["draw"],
            delay = 0
        ) => {
            clear(kind);
            layer.append(el);
            const c: Card = { el, kind, life, draw, born: ctx.clock.t + delay / 1000 };
            el.style.opacity = "0";
            cards.add(c);
            return c;
        };
    /** Comes down like a rubber stamp and stays where it hit. `at` is asked every frame, the camera may still move. */
    const stamped = (
        ctx: Ctx,
        kind: string,
        el: HTMLElement,
        o: { life: number; tilt: number; delay?: number; at(w: number, h: number): P2 }
    ) =>
        show(
            ctx,
            kind,
            el,
            o.life,
            (ms, left) => {
                const { w, h } = area(ctx),
                    p = o.at(w, h),
                    [ew, eh] = [el.offsetWidth / 2 + 8, el.offsetHeight / 2 + 8],
                    x = Math.min(w - ew, Math.max(ew, p.x)),
                    y = Math.min(h - eh, Math.max(eh, p.y)),
                    down = ease.in(clamp(ms / 110)),
                    after = Math.max(0, ms - 110) / 1000,
                    gone = ease.in(clamp(1 - left / 170)),
                    s = calm
                        ? 1
                        : mix(1.9, 1, down) + Math.sin(after * 40) * 0.05 * Math.exp(-after * 16);
                el.style.opacity = String(Math.min(calm ? ms / 160 : down * 1.6, 1 - gone));
                el.style.transform = `translate(${x}px,${y + gone * (calm ? 0 : 26)}px) translate(-50%,-50%) rotate(${
                    o.tilt + (calm ? 0 : (1 - down) * 9 + gone * 5)
                }deg) scale(${s})`;
            },
            o.delay
        );
    /** Where a stamp leaves the die in peace, and the fifteen at the front right. */
    const awayFromDie = (ctx: Ctx) => {
        const { x, z } = of(ctx).die?.position ?? v.set(0, 0, 0);
        return () => (z < 0.7 ? see(ctx, Math.min(-0.7, x), 0, z + 2.3) : see(ctx, 0.4, 0, z - 2.7));
    };

    /** The Parte: how Vienna tells you that somebody is dead. */
    function notice(ctx: Ctx, e: { id: string; die: number; before: number }) {
        const p = player(ctx.view(), e.id);
        if (!p) return;
        const me = e.id === ctx.me(),
            words = obituary(e, p.lives),
            el = make(`om-parte ${me ? "me" : ""}`),
            head = make("om-head", el),
            // Only the first time, and only for the one it happened to.
            lesson = me && p.lives > 1 && once("dead");
        head.innerHTML = CROSS;
        const face = make("om-face", head);
        face.innerHTML = host.face(p.look, true);
        head.insertAdjacentHTML("beforeend", CROSS);
        line("i", "Nach kurzem, schwerem Würfeln", el);
        const name = line("h2", me ? "You" : p.name, el);
        name.classList.toggle("long", !me && p.name.length > 9);
        line("b", words.sum, el);
        line("p", words.rule, el);
        if (words.unused) line("p", words.unused, el);
        if (lesson) {
            const s = line("p", "Lives don't save you. They only pay for owe drahn.", el);
            s.className = "om-lesson";
        }
        stamped(ctx, "parte", el, {
            life: (me ? 2700 : 1900) + (lesson ? 1600 : 0),
            tilt: me ? -1.5 : -3,
            delay: BEATS.lid - 110,
            // The lens is shifted to the middle of what the controls leave free.
            at: (_, h) => {
                const { el: stage, camera } = ctx.stage;
                return { x: stage.clientWidth / 2 - (camera.view?.offsetX ?? 0), y: h * 0.53 };
            }
        });
        void ctx.clock.wait(BEATS.lid).then(() => {
            strike(STRIKES.thud, 0.8);
            buzz(me ? [90, 60, 520] : 45);
        });
    }
    /** From the one who gives to the one who has to take it, in the giver's colour. */
    function arrow(ctx: Ctx, from: string, to: string) {
        const giver = player(ctx.view(), from);
        if (!giver) return;
        const svg = document.createElementNS(NS, "svg"),
            paths = ["edge", "ink", "edge", "ink"].map(cls => {
                const p = document.createElementNS(NS, "path");
                p.setAttribute("class", cls);
                p.setAttribute("pathLength", "1");
                svg.append(p);
                return p;
            });
        svg.setAttribute("class", "om-arrow");
        svg.style.setProperty("--look", host.colour(giver.look));
        const n = (x: number) => x.toFixed(1);
        show(ctx, "arrow", svg, 980, (ms, left) => {
            const a = spot(ctx, from),
                b = spot(ctx, to),
                mid = see(ctx, 0, 0, -0.4),
                far = Math.hypot(b.x - a.x, b.y - a.y),
                // Over the middle of the table, the more the further.
                pull = clamp((far - 40) / 260) * 0.55,
                c = {
                    x: mix((a.x + b.x) / 2, mid.x, pull),
                    y: mix((a.y + b.y) / 2, mid.y, pull) + 14
                },
                cut = (p: P2, by: number): P2 => {
                    const l = Math.hypot(c.x - p.x, c.y - p.y) || 1;
                    return {
                        x: p.x + ((c.x - p.x) * by) / l,
                        y: p.y + ((c.y - p.y) * by) / l
                    };
                },
                // Neighbours sit so close that it has to start on the picture itself.
                s = cut(a, Math.min(30, far * 0.12)),
                t = cut(b, to === ctx.me() ? 6 : Math.min(34, far * 0.2)),
                head = clamp(far / 90) * 30,
                turn = Math.atan2(t.y - c.y, t.x - c.x),
                wing = (d: number) =>
                    `${n(t.x - Math.cos(turn + d) * head)} ${n(t.y - Math.sin(turn + d) * head)}`,
                // Drawn by hand, so not quite a curve.
                q = `M${n(s.x)} ${n(s.y)}C${n(mix(s.x, c.x, 0.7) + 7)} ${n(mix(s.y, c.y, 0.7) - 5)} ${n(
                    mix(t.x, c.x, 0.6) - 6
                )} ${n(mix(t.y, c.y, 0.6) + 6)} ${n(t.x)} ${n(t.y)}`,
                tip = `M${wing(0.62)}L${n(t.x)} ${n(t.y)}L${wing(-0.55)}`,
                line = calm ? 1 : ease.out(clamp(ms / 330)),
                top = calm ? 1 : ease.out(clamp((ms - 270) / 130));
            paths.forEach((p, i) => {
                p.setAttribute("d", i < 2 ? q : tip);
                const k = i < 2 ? line : top;
                p.style.strokeDashoffset = String(1 - k);
                p.style.opacity = k > 0.01 ? "1" : "0";
            });
            svg.style.opacity = String(clamp(Math.min(ms / 60, left / 160)));
        });
    }
    /** "Resi gives it to YOU" */
    function handed(ctx: Ctx, from: string) {
        const giver = player(ctx.view(), from);
        if (!giver) return;
        const el = make("om-handed");
        el.style.setProperty("--look", host.colour(giver.look));
        make("om-face", el).innerHTML = host.face(giver.look, false);
        const p = make("", el);
        const by = line("span", `${giver.name} `, p);
        line("em", "gives it to", by);
        line("b", "YOU", p);
        stamped(ctx, "stamp", el, {
            life: 1700,
            tilt: -4,
            delay: BEATS.bump - 110,
            // Above the cup, which has just arrived in front of me.
            at: () => see(ctx, 0, 0, -2.4)
        });
        void ctx.clock.wait(BEATS.bump).then(() => {
            knuckles(1);
            strike(STRIKES.knuckle, 1, 0, 0.34);
            buzz([140, 50, 60, 40, 60, 40, 160]);
        });
    }
    /** Fifteen exactly: the number on the table rings like a bell. */
    function bell(ctx: Ctx, wait: number) {
        const el = make("om-stamp fifteen");
        line("b", "Fuchzehn!", el);
        stamped(ctx, "stamp", el, {
            life: 1500,
            tilt: -5,
            delay: wait - 110,
            at: awayFromDie(ctx)
        });
        const svg = document.createElementNS(NS, "svg");
        svg.setAttribute("class", "om-ring");
        svg.setAttribute("viewBox", "-60 -60 120 120");
        svg.innerHTML = [30, 44, 58]
            .map(
                (r, i) =>
                    `<path d="M${-r * 0.8} ${-r * 0.5}Q${-r * 1.05} 0 ${-r * 0.78} ${r * 0.54}M${r * 0.79} ${
                        -r * 0.52
                    }Q${r * 1.04} ${i} ${r * 0.8} ${r * 0.5}"/>`
            )
            .join("");
        show(
            ctx,
            "ring",
            svg,
            900,
            (ms, left) => {
                const R = (RING.inner(LIMIT) + RING.out) / 2,
                    a = RING.at(LIMIT),
                    p = see(ctx, Math.cos(a) * R, 0, Math.sin(a) * R),
                    sway = calm ? 0 : Math.sin(ms / 45) * 9 * Math.exp(-ms / 350);
                svg.style.opacity = String(clamp(left / 300));
                svg.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-50%) rotate(${sway}deg)`;
                [...svg.children].forEach(
                    (c, i) => ((c as SVGElement).style.opacity = ms > i * 90 ? "1" : "0")
                );
            },
            wait
        );
        void ctx.clock.wait(wait).then(() => {
            strike(STRIKES.bell, 1);
            strike(STRIKES.slam, 0.5);
            if (!calm) ctx.rig.punch(v.clone().set(0, -0.22, 0));
            buzz([60, 90, 40, 90, 25]);
        });
    }
    /** A drawn hand that takes the cup and shakes it, once in a phone's life. */
    function teach(ctx: Ctx) {
        const { cup } = of(ctx);
        if (!cup) return;
        once("cup");
        const el = make("om-hand");
        el.innerHTML = HAND;
        let going = false;
        show(ctx, "hand", el, 2500, (ms, left) => {
            if (!going && ms > 420) {
                going = true;
                if (!calm) void cup.demo(1700);
            }
            const c = cup.group.position,
                p = see(ctx, c.x, c.y - 0.75, c.z),
                there = ease.inOut(clamp(ms / 420)),
                gone = ease.in(clamp(1 - left / 330)),
                off = (1 - there + gone) * 90;
            el.style.opacity = String(clamp(Math.min(ms / 160, left / 200)));
            el.style.transform = `translate(${p.x + off * 0.5}px,${p.y + off}px)`;
            el.classList.toggle("holding", there > 0.96 && !gone);
        });
    }
    const myTurn = (ctx: Ctx) => {
        const view = ctx.view();
        return view.phase === "playing" && !!view.turn && view.turn === ctx.me();
    };
    return {
        name: "moments",
        init(ctx) {
            wake = awake(() => !!ctx.view().players.length);
        },
        sync(_, ctx) {
            clear();
            lesson = null;
            // Back from another app or a dead line: if it is my turn, I have to know.
            if (!myTurn(ctx)) mine.end();
            else if (!mine.on) mine.begin(ctx.clock.t);
        },
        on: {
            rolled: () => {
                mine.end();
                lesson = null;
                clear("stamp", "hand", "arrow", "ring");
            },
            settled(e, ctx) {
                if (e.bust) notice(ctx, e);
                else if (e.counted && e.total === LIMIT) bell(ctx, arrive(e.before, e.total));
            },
            owed: () => clear("stamp", "hand"),
            async chose(e, ctx) {
                mine.end();
                clear("stamp", "hand");
                arrow(ctx, e.id, e.target);
                if (e.target === ctx.me()) handed(ctx, e.id);
                await ctx.clock.wait(BEATS.bump);
            },
            turn(e, ctx) {
                const { players, total } = ctx.view(),
                    p = players.find(x => x.id === e.id),
                    me = e.id === ctx.me();
                if (me) {
                    mine.begin(ctx.clock.t, e.why !== "chosen");
                    if (!happened("cup")) lesson = ctx.clock.t + 0.7;
                } else mine.end();
                if (total !== LIMIT || !p) return;
                const words = onlyAThree(me ? null : p.name, p.lives),
                    el = make(`om-stamp only ${me ? "me" : ""}`);
                line("b", words.line, el);
                if (words.small) line("span", words.small, el);
                stamped(ctx, "stamp", el, {
                    life: me ? 2400 : 1700,
                    tilt: 2,
                    // The cup is on its way, so this one goes to the far side for me and stays in the middle for others.
                    at: () => see(ctx, 0, 0, me ? -2.4 : 0.4)
                });
                strike(STRIKES.thud, 0.5);
            },
            over: () => {
                mine.end();
                clear("stamp", "arrow", "hand");
            },
            reset: () => {
                mine.end();
                clear();
            }
        },
        signal(from, kind, data, ctx) {
            if (kind !== "knock") return;
            const to = String((data as { to?: unknown } | null)?.to ?? ""),
                { turn } = ctx.view(),
                { t } = ctx.clock;
            // Only whoever keeps the table waiting, and not all night.
            if (to !== turn || from === to || t - heard < 1) return;
            heard = t;
            knuckles(to === ctx.me() ? 1 : 0.7, ctx.seat(to).pos.x / 6);
            of(ctx).mats?.hop(to);
            if (to === ctx.me()) buzz([80, 60, 80]);
        },
        update(_dt, t, ctx) {
            const { busy, choosing } = ctx.view();
            wake?.check();
            // Left the table in the middle of my own turn.
            if (mine.on && !busy && !myTurn(ctx)) mine.end();
            const taken = !!of(ctx).cup?.taken();
            mine.update(t, busy || taken);
            if (lesson !== null && t > lesson) {
                const go = !busy && !choosing && !taken && myTurn(ctx);
                lesson = null;
                if (go) teach(ctx);
            }
            for (const c of [...cards]) {
                const ms = (t - c.born) * 1000;
                if (c.kind === "hand" && (busy || (taken && ms < 420))) drop(c);
                else if (ms >= c.life) drop(c);
                else if (ms >= 0) c.draw(ms, c.life - ms);
            }
        },
        dispose() {
            wake?.stop();
            mine.end();
            layer.remove();
        }
    };
}
