/**
 * The world act of the game. It holds one place at a time, swaps it while nobody looks, and does what is the same
 * everywhere: when the light drops, how the count climbs and how it gets turned down.
 */
import { Fog, Matrix4, Object3D, Texture, Vector3, type Material, type Mesh } from "three";
import { ToneMappingMode } from "postprocessing";
import type { Act, Ctx } from "../stage/act.ts";
import { ambience } from "../stage/audio.ts";
import { ease } from "../stage/clock.ts";
import { calm, clamp, mix, noise, smooth } from "./kit.ts";
import type { Mood, Place, Site } from "./place.ts";
import { seatSize } from "./ring.ts";

export interface House extends Act {
    /** Go somewhere. Resolves when it stands there, finished. */
    show(load: () => Promise<{ default: () => Place }>): Promise<void>;
    /** The light, 0..1.2 of normal. */ dim(k: number): void;
    /** For checks: what the current place costs. */ place(): Place | null;
}

/** Arrive, lean a quarter of a step too far, settle. Never far enough to look like the next number. */
const nudge = (n: number) => (x: number) =>
    ease.out(Math.min(1, x / 0.72)) +
    (Math.sin(clamp((x - 0.5) / 0.5) * Math.PI) * 0.22) / Math.max(1, n);

export function house(fallback: () => Place): House {
    let site: Site | undefined,
        now: Place | null = null,
        run = 0,
        built: () => void,
        quiet: (() => void) | null = null,
        seats = "",
        power = 1,
        dimmed = 1;
    const start = new Promise<void>(r => (built = r));
    const mood: Mood = { count: 0, heat: 0, power: 1, dark: 0, focus: 0, toward: { x: 0, z: 1 } },
        goal = { x: 0, z: 1 },
        M = new Matrix4(),
        P = new Object3D(),
        S = new Vector3();

    const free = (p: Place) => {
        p.root.removeFromParent();
        p.root.traverse(o => {
            const m = o as Mesh;
            m.geometry?.dispose();
            (o as { dispose?(): void }).dispose?.();
            for (const x of [m.material ?? []].flat() as Material[]) {
                const inside: unknown[] = Object.values(x),
                    u = (x as { uniforms?: Record<string, { value: unknown }> }).uniforms;
                if (u) inside.push(...Object.values(u).map(v => v.value));
                for (const t of inside) if (t instanceof Texture) t.dispose();
                x.dispose();
            }
        });
        p.look.environment?.dispose();
        p.dispose?.();
    };
    /** Everybody's seat. Only when somebody came, went or the screen turned. */
    const arrange = (ctx: Ctx) => {
        if (!now?.seats) return;
        const ps = ctx.view().players,
            size = seatSize(ps.length),
            at = ps.map(p => ctx.seat(p.id)),
            key = at.map(s => `${s.pos.x.toFixed(2)},${s.pos.z.toFixed(2)}`).join();
        if (key === seats) return;
        seats = key;
        for (const m of now.seats) {
            for (let i = 0; i < m.count; i++) {
                const s = at[i];
                if (s) {
                    P.position.set(s.pos.x, -0.8, s.pos.z);
                    P.rotation.set(0, Math.atan2(s.inward.x, s.inward.z), 0);
                    P.scale.copy(S.set(size, 1, size));
                    P.updateMatrix();
                    m.setMatrixAt(i, P.matrix);
                } else m.setMatrixAt(i, M.makeScale(0, 0, 0));
            }
            m.instanceMatrix.needsUpdate = true;
        }
    };
    const move = async (load: () => Promise<{ default: () => Place }>, my: number) => {
        await start;
        const s = site!,
            { stage } = s;
        let next: Place;
        performance.clearMeasures("place");
        const began = performance.now();
        try {
            next = (await load()).default();
            await next.build(s);
        } catch (e) {
            // Rather a plain table than none.
            console.error("place", e);
            next = fallback();
            await next.build(s);
        }
        performance.measure("place", { start: began });
        // Somebody changed their mind meanwhile.
        if (my !== run) return free(next);
        quiet?.();
        quiet = null;
        if (now) free(now);
        now = next;
        const { scene } = stage,
            l = next.look;
        scene.background = l.background;
        scene.fog = l.fog ? new Fog(l.fog.color) : null;
        scene.environment = l.environment;
        scene.environmentIntensity = l.environmentIntensity ?? 1;
        stage.bloom.intensity = l.bloom ?? 0.55;
        stage.bloom.luminanceMaterial.threshold = l.bloomThreshold ?? 1.05;
        stage.vignette.darkness = l.vignette ?? 0.5;
        stage.tone.mode = l.tone ?? ToneMappingMode.ACES_FILMIC;
        s.shared["view"] = next.view;
        s.shared["dressDice"]?.(next.dice ?? { die: "oak" });
        for (const m of next.seats ?? []) {
            m.frustumCulled = false;
            next.root.add(m);
        }
        seats = "";
        arrange(s);
        next.sync?.(s.view(), s);
        // Shaders get ready before anybody sees the place, for the buffer they will be drawn into.
        stage.renderer.setRenderTarget(stage.composer.inputBuffer);
        const compiled = stage.renderer.compileAsync(next.root, stage.camera, scene);
        stage.renderer.setRenderTarget(null);
        await Promise.race([compiled, new Promise(r => setTimeout(r, 4000))]);
        if (my !== run) return;
        scene.add(next.root);
        if (next.sound) quiet = ambience((ac, out) => next.sound!(ac, out));
    };
    const crank = (ctx: Ctx, to: number, ms: number, e = ease.inOut) => {
        const from = mood.count;
        return ctx.clock.tween(ms, k => (mood.count = mix(from, to, k)), e);
    };
    const face = (ctx: Ctx, id: string | null) => {
        const s = id ? ctx.seat(id).inward : null;
        goal.x = s ? -s.x : 0;
        goal.z = s ? -s.z : 0;
    };
    let ready = Promise.resolve();
    /** What the place does with a moment, next to what the house does. It must not break the house. */
    const also = async (type: string, e: unknown, ctx: Ctx) => {
        await (now?.on as Record<string, (e: unknown, c: Ctx) => unknown> | undefined)?.[type]?.(
            e,
            ctx
        );
    };
    const on: Act["on"] = {
        async started(_, ctx) {
            // Whoever has the slowest line still sees the table before the first throw.
            await Promise.race([ready, ctx.clock.wait(4000)]);
            mood.focus = 0;
            mood.count = 0;
            face(ctx, null);
            // Somebody finds the switch.
            await ctx.clock.tween(160, k => (power = mix(0.5, 0.04, k)));
            await ctx.clock.wait(160);
            await ctx.clock.tween(420, k => (power = k), ease.out);
        },
        turn: (e, ctx) => face(ctx, e.id),
        async settled(e, ctx) {
            if (!e.counted) {
                // Free: a shrug, and it stays.
                const c = mood.count;
                return ctx.clock.tween(260, k => (mood.count = c + Math.sin(k * Math.PI) * 0.16));
            }
            if (e.bust) {
                await crank(ctx, 15, 160 + (15 - Math.min(15, mood.count)) * 40, ease.in);
                await crank(ctx, 16, 150, ease.in);
                if (!calm) ctx.rig.shake(0.55);
                return;
            }
            await crank(
                ctx,
                e.total,
                240 + (e.total - e.before) * 34 + smooth(9, 15, e.total) * 260,
                nudge(e.total - e.before)
            );
        },
        async died(e, ctx) {
            if (!calm) ctx.rig.shake(0.22);
            const p = power;
            await ctx.clock.tween(calm ? 260 : 70, k => {
                power = mix(p, 0.012, k);
                mood.dark = k;
            });
            face(ctx, e.id);
            await ctx.clock.wait(430);
            await crank(ctx, 0, 820, ease.in);
            if (!calm) ctx.rig.shake(0.4);
            await ctx.clock.wait(170);
            if (!calm) {
                await ctx.clock.tween(90, k => (power = k * 0.55));
                await ctx.clock.tween(150, k => (power = mix(0.55, 0.08, k)));
            }
            await ctx.clock.tween(
                480,
                k => {
                    power = mix(0.08, 1, k);
                    mood.dark = 1 - k;
                },
                ease.out
            );
        },
        async owed(e, ctx) {
            const from = (mood.count ||= e.from);
            // Lean into it, then let it whirl down.
            await crank(ctx, from + 0.3, 170, ease.out);
            await crank(ctx, 0, 560 + from * 52, x =>
                x < 0.86 ? (x / 0.86) ** 2.1 : 1 - Math.sin(((x - 0.86) / 0.14) * Math.PI) * 0.035
            );
            if (!calm) ctx.rig.shake(0.28);
        },
        over(e, ctx) {
            face(ctx, e.winner);
            void ctx.clock.tween(900, k => (mood.focus = k));
            // On a slow machine the reset can already be queued: the winner still gets a moment.
            return ctx.clock.wait(1600);
        },
        reset(_, ctx) {
            mood.focus = mood.count = 0;
            power = 0.5;
            face(ctx, null);
        }
    };
    for (const type of [...Object.keys(on), "rolled", "chose", "joined", "left", "readied"]) {
        const own = (on as Record<string, (e: unknown, c: Ctx) => unknown>)[type];
        (on as Record<string, unknown>)[type] = (e: unknown, c: Ctx) =>
            Promise.all([
                own?.(e, c),
                also(type, e, c).catch(err => console.error("place", type, err))
            ]);
    }
    return {
        name: "house",
        show(load) {
            const my = ++run;
            return (ready = move(load, my));
        },
        dim: k => void (dimmed = k),
        // Not before it can be seen.
        place: () => (now?.root.parent ? now : null),
        init(ctx) {
            site = Object.assign(Object.create(ctx) as Site, {
                low: ctx.stage.quality === "low",
                breathe: () => new Promise<void>(r => setTimeout(r))
            });
            ctx.shared["house"] = { ready: () => ready };
            built();
        },
        sync(v, ctx) {
            mood.count = v.phase === "playing" ? v.total : 0;
            power = v.phase === "lobby" ? 0.5 : 1;
            dimmed = 1;
            mood.dark = 0;
            mood.focus = v.phase === "over" ? 1 : 0;
            face(ctx, v.phase === "over" ? v.winner : v.turn);
            Object.assign(mood.toward, goal);
            now?.sync?.(v, site!);
        },
        on,
        update(dt, t, ctx) {
            const { scene } = ctx.stage;
            if (!now || !site) return;
            arrange(ctx);
            const k = Math.min(1, dt * 3);
            mood.toward.x += (goal.x - mood.toward.x) * k;
            mood.toward.z += (goal.z - mood.toward.z) * k;
            mood.heat = smooth(9, 15.4, mood.count);
            // The light gets nervous near the end. Never a flash.
            const hum = calm
                ? 1
                : 1 -
                  mood.heat * 0.1 * noise(t * 7, 3) +
                  (mood.heat > 0.6 ? 0.03 * Math.sin(t * 31) : 0);
            mood.power = power * dimmed * hum;
            const f = now.look.fog,
                far = Number(ctx.shared["distance"] ?? 16);
            if (f && scene.fog instanceof Fog) {
                scene.fog.color = f.color;
                scene.fog.near = far + f.near;
                scene.fog.far = far + f.far;
            }
            now.update(dt, t, mood, site);
        }
    };
}
