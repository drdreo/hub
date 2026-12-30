import { ease, type Ease } from "../../../src/stage/clock.ts";
import { EffectPass, type Effect } from "postprocessing";
import { Vector3 } from "three";
import type { Ctx } from "../../../src/stage/act.ts";
import type { Shot } from "../../../src/stage/rig.ts";

const never = new Promise<never>(() => {});

/** Handed to every running beat. After a `sync` it goes dead: tweens stop writing and waits never return. */
export interface Beat {
    readonly live: boolean;
    wait(ms: number): Promise<void>;
    tween(ms: number, fn: (k: number) => void, e?: Ease, delay?: number): Promise<void>;
    /** Freeze the whole world for this long in real time, then go on. */
    stop(ms: number): Promise<void>;
}

/** Hit-stop, slow motion and cancellable beats. The only thing in this lab that writes `clock.scale`. */
export class Show {
    /** Seconds the audience has really been watching, unaffected by slow motion. */
    real = 0;
    /** Seconds since the last frame, in the same sense. */
    rdt = 0;
    readonly calm =
        matchMedia("(prefers-reduced-motion: reduce)").matches ||
        new URLSearchParams(location.search).has("calm");
    ctx!: Ctx;
    /** False until the first sync: the director already draws frames while `init` is still loading fonts. */
    ready = false;
    private applied = 1;
    private epoch = 0;
    private frozen = 0;
    private slowed: { from: number; ms: number; scale: number } | null = null;
    private waiting: { at: number; done: () => void }[] = [];
    private lastFlash = -9;
    private quit: (() => void)[] = [];

    get low() {
        return this.ctx.stage.quality === "low";
    }
    init(ctx: Ctx) {
        this.ctx = ctx;
    }
    /** Real-time freeze. Nothing moves, not even particles. */
    freeze(ms: number) {
        this.frozen = Math.max(this.frozen, this.real + ms / 1000);
    }
    /** Slow motion that eases back to normal over its last 40 %. */
    slow(ms: number, scale: number) {
        this.slowed = { from: this.real, ms: ms / 1000, scale };
    }
    /** True if a full-screen flash is allowed now: at most two a second, none with reduced motion. */
    mayFlash() {
        if (this.calm || this.real - this.lastFlash < 0.5) return false;
        this.lastFlash = this.real;
        return true;
    }
    /** Runs a beat. The returned promise resolves when it ends or when a sync cuts it off. */
    run(fn: (b: Beat) => Promise<void>): Promise<void> {
        const mine = this.epoch,
            { clock } = this.ctx,
            live = () => mine === this.epoch;
        const b: Beat = {
            get live() {
                return live();
            },
            wait: async ms => {
                await clock.wait(ms);
                if (!live()) await never;
            },
            tween: async (ms, fn, e = ease.inOut, delay = 0) => {
                await clock.tween(ms, k => live() && fn(k), e, delay);
                if (!live()) await never;
            },
            stop: async ms => {
                this.freeze(ms);
                await new Promise<void>(done => this.waiting.push({ at: this.real + ms / 1000, done }));
                if (!live()) await never;
            }
        };
        return Promise.race([fn(b), new Promise<void>(r => this.quit.push(r))]);
    }
    reset() {
        this.ready = true;
        this.epoch++;
        for (const q of this.quit) q();
        this.quit = [];
        this.waiting = [];
        this.frozen = 0;
        this.slowed = null;
        this.applied = this.ctx.clock.scale = 1;
    }
    /** Call first in the act's update. Returns seconds of real time. */
    update(dt: number) {
        this.rdt = dt / this.applied;
        this.real += this.rdt;
        for (const w of this.waiting.filter(w => w.at <= this.real)) w.done();
        this.waiting = this.waiting.filter(w => w.at > this.real);
        let s = 1;
        if (this.slowed) {
            const k = (this.real - this.slowed.from) / this.slowed.ms;
            if (k >= 1) this.slowed = null;
            else
                s =
                    k < 0.6
                        ? this.slowed.scale
                        : this.slowed.scale + (1 - this.slowed.scale) * ((k - 0.6) / 0.4);
        }
        // Never quite 0: real time is derived from the scaled one.
        if (this.real < this.frozen) s = 0.004;
        this.applied = this.ctx.clock.scale = s;
        return this.rdt;
    }
}

/**
 * Adds a screen effect in its own pass, right after the scene is drawn. `stage.addEffect` would merge it with SMAA,
 * which reads the untouched scene again along every edge: warped or greyed pictures get bright coloured outlines there.
 */
export function addScreenEffect(ctx: Ctx, e: Effect) {
    ctx.stage.composer.addPass(new EffectPass(ctx.stage.camera, e), 1);
}

/** The rig backs away on narrow screens. Close-ups want most of that undone. */
export function closeUp(ctx: Ctx, pos: Vector3, look: Vector3, fov = 36, keep = 0.35): Shot {
    const pull = Math.max(1, 1.18 / Math.max(0.42, ctx.stage.camera.aspect)) ** 0.82;
    return {
        pos: pos
            .clone()
            .sub(look)
            .multiplyScalar(pull ** keep / pull)
            .add(look),
        look,
        fov
    };
}

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (a: number, b: number, x: number) => {
    const k = clamp((x - a) / (b - a));
    return k * k * (3 - 2 * k);
};
/** Frame-rate independent approach. */
export const damp = (a: number, b: number, rate: number, dt: number) =>
    b + (a - b) * Math.exp(-rate * dt);
/** How dangerous a count is, 0..1. Quiet until 9, then it climbs hard. */
export const danger = (total: number) =>
    total < 10 ? (total / 10) * 0.16 : [0.3, 0.42, 0.55, 0.7, 0.85, 1][Math.min(5, total - 10)]!;

export async function loadFont(family: string, weights: string, sample = "0123456789 ÜÄÖß") {
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, "+")}${
        weights && `:wght@${weights}`
    }&display=swap`;
    const loaded = new Promise(r => ((l.onload = r), (l.onerror = r)));
    document.head.append(l);
    const all = loaded.then(() =>
        Promise.all(
            (weights || "400").split(";").map(w => document.fonts.load(`${w} 80px "${family}"`, sample))
        )
    );
    await Promise.race([all.catch(() => {}), new Promise(r => setTimeout(r, 3000))]);
}

/** Portrait phones cut off the players left and right. A step back keeps everyone in the picture. */
export function back(ctx: Ctx, s: Shot): Shot {
    const k = ctx.stage.camera.aspect < 0.8 ? 1.2 : 1;
    return { ...s, pos: s.pos.clone().sub(s.look).multiplyScalar(k).add(s.look) };
}
/** Raises the die by `up` on top of whatever the dice act does with it, without fighting over who writes the height. */
export function makeLift() {
    let base = 0,
        wrote = NaN;
    return (die: { position: Vector3 }, up: number) => {
        if (die.position.y !== wrote) base = die.position.y;
        wrote = die.position.y = base + up;
        // Stored heights are 64 bit floats, so an untouched one compares equal next frame.
    };
}
