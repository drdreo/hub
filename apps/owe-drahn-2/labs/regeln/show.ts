/** Modest visuals for the new moments: a beer mat that carries the count from player to player, and one loud line. */
import {
    CanvasTexture,
    CylinderGeometry,
    Mesh,
    MeshStandardMaterial,
    SRGBColorSpace,
    Vector3
} from "three";
import { Cell } from "../../src/cell.ts";
import { OWE_MIN } from "../../src/game/engine.ts";
import type { Act, Ctx, View } from "../../src/stage/act.ts";
import type { Director } from "../../src/stage/director.ts";
import { ease } from "../../src/stage/clock.ts";
import type { HEvent } from "./rules.ts";

export const INK = "#1d1711",
    PAPER = "#f6ead0",
    RED = "#c8321f";
export interface Shout {
    text: string;
    /** Changes with every shout, so the same words pop again. */ n: number;
}
/** What the table is shouting right now. */
export const shout = new Cell<Shout | null>(null);

export function houseShow(director: () => Director): Act {
    const face = Object.assign(document.createElement("canvas"), { width: 256, height: 256 }),
        g = face.getContext("2d")!,
        map = new CanvasTexture(face);
    map.colorSpace = SRGBColorSpace;
    let mat: Mesh,
        shown = -1,
        shouts = 0;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const draw = (n: number) => {
        if (n === shown) return;
        shown = n;
        const hot = n >= OWE_MIN;
        g.fillStyle = hot ? RED : PAPER;
        g.fillRect(0, 0, 256, 256);
        g.strokeStyle = hot ? PAPER : INK;
        g.lineWidth = 7;
        g.beginPath();
        g.arc(128, 128, 108, 0, 7);
        g.stroke();
        g.fillStyle = hot ? PAPER : INK;
        g.font = '130px "Alfa Slab One", Rockwell, serif';
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(String(n), 128, 138);
        map.needsUpdate = true;
    };
    const spot = (ctx: Ctx, id: string | null) => {
        const v = id ? ctx.seat(id).pos.clone().multiplyScalar(0.56) : new Vector3(0, 0, 2.2);
        v.y = 0.06;
        return v;
    };
    /** Slide or throw the mat to a player. */
    const go = (ctx: Ctx, id: string | null, ms: number, high = 0) => {
        const a = mat.position.clone(),
            b = spot(ctx, id),
            turn = mat.rotation.y;
        return ctx.clock.tween(
            ms,
            k => {
                mat.position.lerpVectors(a, b, k);
                mat.position.y = 0.06 + Math.sin(k * Math.PI) * high;
                mat.rotation.y = turn + (high && !calm ? k * Math.PI * 4 : 0);
            },
            high ? ease.linear : ease.out
        );
    };
    const patch = (p: Partial<View>) => {
        const v = director().view;
        v.value = { ...v.value, ...p };
    };
    const lives = (ctx: Ctx, set: Record<string, number>) => {
        patch({
            players: ctx.view().players.map(p => (p.id in set ? { ...p, lives: set[p.id]! } : p))
        });
        // The plain seats only redraw on core events, so ask them to look again.
        for (const a of director().acts) if (a.name === "base-seats") a.sync?.(ctx.view(), ctx);
    };
    const name = (ctx: Ctx, id: string, start = false) =>
        id === ctx.me()
            ? start
                ? "You"
                : "you"
            : (ctx.view().players.find(p => p.id === id)?.name ?? "?");
    const verb = (ctx: Ctx, id: string, you: string, they: string) => (id === ctx.me() ? you : they);
    const say = async (ctx: Ctx, text: string, ms: number) => {
        const n = ++shouts;
        shout.value = { text, n };
        void ctx.clock.wait(ms + 900).then(() => {
            if (shout.value?.n === n) shout.value = null;
        });
        await ctx.clock.wait(ms);
    };
    type On = {
        [K in HEvent["type"]]?: (e: Extract<HEvent, { type: K }>, ctx: Ctx) => Promise<void> | void;
    };
    const on: On = {
        started: (_e, ctx) => void go(ctx, null, 400),
        rolled(_e, ctx) {
            draw(ctx.view().total);
        },
        async owed(e, ctx) {
            draw(0);
            mat.position.y = 0.06;
            await say(ctx, `${name(ctx, e.id, true)} ${verb(ctx, e.id, "turn", "turns")} it down`, 600);
        },
        async died(e, ctx) {
            await say(
                ctx,
                `${name(ctx, e.id, true)} ${verb(ctx, e.id, "are", "is")} dead, ${e.total}!`,
                900
            );
        },
        turn: (e, ctx) => go(ctx, e.id, e.why === "chosen" ? 420 : 260),
        async thrown(e, ctx) {
            lives(ctx, { [e.id]: e.lives });
            draw(e.total);
            void say(
                ctx,
                `${name(ctx, e.id, true)} ${verb(ctx, e.id, "throw", "throws")} ${e.total} at ${name(
                    ctx,
                    e.target
                )}`,
                900
            );
            await go(ctx, e.target, 620, 2.6);
            await ctx.clock.wait(280);
        },
        async cranked(e, ctx) {
            patch({ total: e.total });
            draw(e.total);
            void ctx.clock.tween(240, k => (mat.position.y = 0.06 + Math.sin(k * Math.PI) * 0.5));
            await say(
                ctx,
                `${name(ctx, e.id, true)} ${verb(ctx, e.id, "crank", "cranks")} it to ${e.total}`,
                650
            );
        },
        pushed: (e, ctx) =>
            say(ctx, `${name(ctx, e.id, true)} ${verb(ctx, e.id, "roll", "rolls")} again!`, 350),
        async swapped(e, ctx) {
            await say(
                ctx,
                `${name(ctx, e.id, true)} ${verb(ctx, e.id, "swap", "swaps")} lives with ${name(
                    ctx,
                    e.target
                )}`,
                550
            );
            lives(ctx, { [e.id]: e.lives, [e.target]: e.theirs });
            await ctx.clock.wait(500);
        },
        async stole(e, ctx) {
            const t = ctx.view().players.find(p => p.id === e.target)!;
            lives(ctx, { [e.id]: e.lives, [t.id]: t.lives - 1 });
            await say(
                ctx,
                `${name(ctx, e.id, true)} ${verb(ctx, e.id, "steal", "steals")} a life from ${name(
                    ctx,
                    e.target
                )}`,
                850
            );
        },
        haunted: (e, ctx) =>
            say(
                ctx,
                `${name(ctx, e.id, true)} ${verb(ctx, e.id, "haunt", "haunts")} ${name(ctx, e.target)}`,
                700
            ),
        async returned(e, ctx) {
            lives(ctx, { [e.id]: 1 });
            await say(
                ctx,
                `${name(ctx, e.id, true)} ${verb(ctx, e.id, "are", "is")} back from the dead!`,
                1000
            );
        },
        async fifteen(e, ctx) {
            const paid = ctx.view().players.filter(p => e.paid.includes(p.id));
            lives(ctx, Object.fromEntries(paid.map(p => [p.id, p.lives - 1])));
            await say(ctx, `Exactly 15! Everyone else pays`, 1000);
        },
        async over(e, ctx) {
            await say(ctx, `${name(ctx, e.winner, true)} ${verb(ctx, e.winner, "win", "wins")}!`, 1200);
        }
    };
    return {
        name: "house-rules",
        init({ stage }) {
            const side = new MeshStandardMaterial({ color: "#cdbb93", roughness: 1 }),
                top = new MeshStandardMaterial({ map, roughness: 0.95 });
            mat = new Mesh(new CylinderGeometry(0.72, 0.72, 0.07, 48), [side, top, side]);
            // Upright for the camera.
            mat.geometry.rotateY(Math.PI / 2);
            mat.castShadow = mat.receiveShadow = true;
            stage.scene.add(mat);
            draw(0);
            void document.fonts?.load('130px "Alfa Slab One"').then(() => {
                const n = shown;
                shown = -1;
                draw(n);
            });
        },
        sync(view, ctx) {
            draw(view.total);
            mat.position.copy(spot(ctx, view.turn));
        },
        on: { ...on, settled: e => draw(e.bust ? 0 : e.total) } as Act["on"],
        update: (_dt, _t, ctx) => draw(ctx.view().total > 15 ? 0 : ctx.view().total)
    };
}
