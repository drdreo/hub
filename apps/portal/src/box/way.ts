/**
 * The way into a game: the box comes up to the eye, its sleeve flies off, and the eye falls into the scene in the
 * drawer and through a door in it to the game. The way back is the same thing with the weight of the parts: out of
 * the scene, the sleeve slams shut, the box falls on the table.
 * The scene is drawn here with a 2D canvas below the boxes, sharp at every size.
 */
import { clamp, ease, mix, trace } from "../paper/shape";
import type { Approach } from "../dive";
import { wearOff } from "./ink";
import type { Inside } from "./inside";
import { DEEP } from "./inside";

/** Where the hole is on the window, from its middle, and the length of the unit of the scene in pixels. */
export interface Start {
    x: number;
    y: number;
    r: number;
}
/** How the front lies at a moment: its two axes for one unit, and how you look into it. */
export interface Pose {
    axes: [number, number, number, number];
    sway: [number, number];
}

/** Seconds. Here the eye waits in front of the door when the game is late, and here it is through. */
const HOLD = 0.84;
const END = 1.28;
const UP = 0.34;
const OFF = [0.2, 0.62] as const;
const FALL = 0.22;

export class Way {
    /** Seconds on the way in. */
    s = 0;
    dir: 1 | -1 = 1;
    /** The box: 0 on the table, 1 before the eye. */
    lift = 0;
    /** The sleeve: 0 closed, 1 gone. */
    slide = 0;
    /** The eye: 0 above the box, `end` in the game. It is the logarithm of the size of the door. */
    way = 0;
    /** What flew out of the box: 0 in it, 1 gone. */
    burst = 0;
    /** How far the door to the game is open. */
    open = 0;
    /** Seconds since the sleeve has slammed shut on the way back. */
    slammed = -1;
    /** Somebody waits for the way back to end. */
    hurry = 1;
    game: Approach | undefined;
    landed = false;
    hold = 1;
    end = 2;
    /** From here on (see `c`) the drawer is out of the picture. */
    rimless = 1;
    private rate = 1;
    private back = { b: 0, way: 0, slide: 0, lift: 0, burst: 0 };
    private readonly zd: number;

    constructor(
        readonly inside: Inside,
        /** On the table. */
        public from: Start,
        /** In front of the eye. */
        public to: Start,
        private W: number,
        private H: number
    ) {
        const { door, layers } = inside.world;
        this.zd = layers[door.after]!.z;
        this.measure(W, H);
    }

    measure(W: number, H: number) {
        this.W = W;
        this.H = H;
        const { door } = this.inside.world;
        // Smallest distance from the middle of the door to its edge.
        const edge = door.shape(0);
        let inner = 9;
        for (let i = 0; i < edge.length; i += 2) {
            const [ax, ay] = [edge[i]!, edge[i + 1]!];
            const [bx, by] = [edge[(i + 2) % edge.length]!, edge[(i + 3) % edge.length]!];
            const l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
            const k = clamp(-(ax * (bx - ax) + ay * (by - ay)) / l2);
            inner = Math.min(inner, Math.hypot(ax + (bx - ax) * k, ay + (by - ay) * k));
        }
        const { r } = this.to;
        const done = this.way / this.end;
        // At least so far that the drawer is out of the picture.
        const size = r / this.inside.peek.hole[2];
        this.rimless = Math.max(0.5, 1 - (0.86 * size) / W, 1 - (1.36 * size) / H);
        const out = -Math.log(1 - (this.rimless + 0.06) / (1 + this.zd));
        this.hold = Math.max(Math.log(Math.max(W, H) / 2 / (r * 1.15)), out);
        this.end = Math.max(
            this.hold + 1,
            Math.log((Math.hypot(W, H) / 2 / (inner * door.r * r)) * 1.04)
        );
        if (this.way) this.way = done * this.end;
    }

    /** Starts at the game, for the way back. */
    atEnd() {
        Object.assign(this, { s: END, lift: 1, slide: 1, burst: 1, way: this.end, open: 1, dir: 1 });
        this.landed = false;
        this.turnBack();
    }
    turnBack() {
        if (this.dir < 0) return;
        this.dir = -1;
        const { way, slide, lift, burst } = this;
        this.back = { b: 0, way, slide, lift, burst };
    }

    step(dt: number): "home" | "there" | undefined {
        return this.dir > 0 ? this.goIn(dt) : this.goBack(dt);
    }
    private goIn(dt: number) {
        const { hold, end } = this;
        const ready = !!this.game?.isReady;
        const go = ready || this.open > 0;
        // Never fly through a closed door.
        const wall = this.open > 0.3 ? END : HOLD + 0.03;
        const want = go ? 1 : clamp((HOLD - this.s) / 0.17, 0.004);
        this.rate += clamp(want - this.rate, -dt * 9, dt * 7);
        this.s = Math.min(this.s + dt * this.rate, wall);
        if (ready && this.s > HOLD - 0.17) this.open = Math.min(1, this.open + dt / 0.28);
        const { s } = this;
        this.lift = 1 - (1 - clamp(s / UP)) ** 2.4;
        this.slide = clamp((s - OFF[0]) / (OFF[1] - OFF[0]));
        this.burst = clamp((s - OFF[0] - 0.03) / 0.66);
        const long = HOLD - FALL;
        if (s <= HOLD) this.way = hold * clamp((s - FALL) / long) ** 1.7;
        else {
            // On to the door without a jolt.
            const k = (s - HOLD) / (END - HOLD);
            const way = end - hold;
            const m0 = Math.min(way * 2, ((1.7 * hold) / long) * (END - HOLD));
            const m1 = way * 0.5;
            this.way =
                hold +
                (k ** 3 - 2 * k * k + k) * m0 +
                (3 * k * k - 2 * k ** 3) * way +
                (k ** 3 - k * k) * m1;
        }
        return s >= END - 0.001 ? ("there" as const) : undefined;
    }
    private goBack(dt: number) {
        const { hold, end, back } = this;
        const before = back.b;
        back.b += dt * this.hurry;
        const out = back.way > 0 ? 0.5 * Math.sqrt(clamp(back.way / end, 0.12)) : 0;
        const close = 0.27 * Math.sqrt(back.slide);
        const shut = Math.max(0, out - 0.17) + close;
        const fall = 0.25 * Math.sqrt(back.lift);
        const k = out ? clamp(back.b / out) : 1;
        // It starts softly and comes to rest above the open drawer.
        this.way = back.way * (1 - mix(1 - (1 - k) ** 2.2, k * k * (3 - 2 * k), 0.6));
        // The sleeve falls into its place, faster and faster.
        const q = close ? clamp((back.b - shut + close) / close) : 1;
        this.slide = back.slide * (1 - q * q);
        this.burst = Math.min(
            this.burst,
            back.burst * (1 - clamp(back.b / Math.max(0.05, shut - 0.03)))
        );
        if (back.slide > 0.05 && before < shut && back.b >= shut) this.slammed = 0;
        else if (this.slammed >= 0) this.slammed += dt;
        const l = clamp((back.b - shut - 0.03) / fall);
        this.lift = back.lift * (1 - l ** 1.9);
        this.open = Math.min(this.open, ease(this.way, hold * 0.95, hold + (end - hold) * 0.42));
        return back.b >= shut + 0.03 + fall ? ("home" as const) : undefined;
    }

    /** How far the live game is still away, as its size. */
    get size() {
        return mix(0.86, 1, ease(this.way, this.hold, this.end));
    }
    /** 0 in front of the box, 1 at its front: how far the camera has come, compared to its distance. */
    get c() {
        return (1 + this.zd) * (1 - Math.exp(-this.way));
    }
    get near() {
        return clamp(this.way / this.hold);
    }
    /** Stands still in front of the door, for people who do not want to fly. */
    stand() {
        Object.assign(this, { lift: 1, slide: 1, burst: 1, way: this.hold * 0.96 });
    }
    /** Where the hole is now. */
    get start(): Start {
        const { from, to, lift } = this;
        return {
            x: mix(from.x, to.x, lift),
            y: mix(from.y, to.y, lift),
            r: from.r ** (1 - lift) * to.r ** lift
        };
    }
    get camera(): [number, number] {
        const { door } = this.inside.world;
        const { x, y, r } = this.to;
        const { hold, way } = this;
        const g = ease(way, 0, hold);
        const rise = (door.rise ?? 0) * (1 - ease(way, hold * 0.95, hold + 0.9));
        return [(x + door.x * r) * g, (y + (door.y - rise) * r) * g];
    }

    /** The scene, as large as the window. */
    draw(ctx: CanvasRenderingContext2D, dpr: number, pose: Pose) {
        const { inside, W, H, c, start } = this;
        const { world, t } = inside;
        const [camX, camY] = this.camera;
        const m = { t, near: this.near, open: this.open, small: false };
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        const [a, b, p, q] = pose.axes;
        const layer = (z: number, draw: () => void) => {
            // The sheet with the door stays until the door has opened over the whole window.
            if (1 + z - c < (z === this.zd ? 0.0004 : 0.012)) return;
            const k = (1 + z) / (1 + z - c);
            const sx = pose.sway[0] * z * DEEP;
            const sy = pose.sway[1] * z * DEEP;
            ctx.save();
            ctx.translate(
                W / 2 + (start.x - camX - a * sx - p * sy) * k,
                H / 2 + (start.y - camY - b * sx - q * sy) * k
            );
            ctx.transform(a * k, b * k, p * k, q * k, 0, 0);
            draw();
            ctx.restore();
        };
        world.layers.forEach((l, i) => {
            layer(l.z, () => {
                inside.ink(ctx, this.way < this.hold + 0.6);
                l.draw(ctx, m);
            });
            if (i !== world.door.after || this.open <= 0) return;
            const { x, y, r, shape } = world.door;
            const grown = r * ease(this.open);
            layer(l.z, () => {
                const outline = shape(t);
                // Edge of the door, then the opening to the game itself.
                ctx.beginPath();
                trace(ctx, outline, x, y, grown * 1.07);
                ctx.fillStyle = "rgba(0,0,0,.35)";
                ctx.fill();
                ctx.globalCompositeOperation = "destination-out";
                ctx.fillStyle = "#000";
                ctx.beginPath();
                trace(ctx, outline, x, y, grown);
                ctx.fill();
            });
        });
        const { door } = world;
        const k = (1 + this.zd) / (1 + this.zd - Math.min(c, this.zd + 0.98));
        wearOff(
            ctx,
            W,
            H,
            k * (start.r / this.to.r),
            W / 2 + (start.x + door.x * start.r - camX) * k,
            H / 2 + (start.y + door.y * start.r - camY) * k,
            0.5
        );
    }
}
