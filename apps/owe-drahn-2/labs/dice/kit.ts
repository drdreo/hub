/** What the three takes share: the hand that grabs and flicks, what the others see of it, playback, jumping pawns. */
import {
    CapsuleGeometry,
    Mesh,
    Plane,
    Quaternion,
    Raycaster,
    Vector2,
    Vector3,
    type Object3D
} from "three";
import { bustChance, type Throw } from "../../src/game/engine.ts";
import type { Ctx } from "../../src/stage/act.ts";
import { clamp, UP } from "./look.ts";
import { HZ, type Hit, type Path, type Plan, type Roll } from "./sim.ts";

export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

/** Turns the thrower's own space (they sit at +Z) to where they really sit. */
export const seatTurn = (ctx: Ctx, id: string) =>
    new Quaternion().setFromAxisAngle(UP, Math.PI / 2 - ctx.seat(id).angle);
export const risk = (ctx: Ctx) => bustChance(ctx.view().total);
/** Can this player throw right now, for real or just for fun while no round is on? */
export function mayThrow(ctx: Ctx, id: string | null): "roll" | "toy" | null {
    const v = ctx.view();
    if (!id) return null;
    if (v.phase !== "playing") return v.busy ? null : "toy";
    return v.turn === id && !v.busy ? "roll" : null;
}

export interface Hold {
    id: string;
    mine: boolean;
    /** Where the hand is, in the world. */ at: Vector3;
    vel: Vector3;
    /** 0..1 how wildly it is being shaken. */ shake: number;
    since: number;
    seen: number;
}
export interface HandOpts {
    /** What to grab. */ target(): Vector3;
    /** Height of the hand while it holds. */ y: number;
    /** How far in pixels a finger may miss. */ reach?: number;
    /** Where the hand of a seat rests, distance from the centre. */ rest: number;
    grab?(h: Hold): void;
    drop?(h: Hold): void;
    /** My throw. The hand already told the server. */ release(
        t: Throw,
        h: Hold,
        toy: Roll | null
    ): void;
    /** Someone throws for fun in the lobby. */ toy(id: string, r: Roll): void;
    /** Read a throw from the last moments of the drag. Return null to put it back down. */
    read?(trail: Trail, h: Hold): Throw | null;
    /** Touched and let go at once. True throws it, false puts it back down. */
    tap?(h: Hold): boolean;
    /** Touched by somebody who may not throw right now. */ poke?(): void;
    /** Take over a drag that starts while nothing can be thrown. */
    other?(phase: "down" | "move" | "up", e: PointerEvent, p: Vector3): boolean;
}
export interface Trail {
    /** Newest last: seconds, world x z, screen x y. */ pts: {
        t: number;
        x: number;
        z: number;
        sx: number;
        sy: number;
    }[];
    shaken: number;
    /** Latest news of the finger, also when it kept still. */ now: number;
}

/** Reads a flick: the fastest forward stretch of the last quarter second. */
export function readFlick(tr: Trail): Throw | null {
    const pts = tr.pts.filter(p => tr.now - p.t < 0.26);
    let best = 0,
        vx = 0,
        vz = -1,
        bend = 0,
        len = 0;
    for (let i = 0; i < pts.length; i++)
        for (let j = i + 1; j < pts.length; j++) {
            const a = pts[i]!,
                b = pts[j]!,
                dt = b.t - a.t;
            // Slow phones deliver few points, then neighbours have to do.
            if (dt < 0.012 || (dt > 0.09 && j > i + 1)) continue;
            const x = (b.x - a.x) / dt,
                z = (b.z - a.z) / dt,
                // Forward counts full, sideways nearly, backwards not at all.
                s = Math.hypot(x, Math.min(0, z)) * (z > 0 ? 0.5 : 1);
            if (s > best) [best, vx, vz] = [s, x, Math.min(-0.2 * Math.abs(x), z)];
        }
    for (let i = 2; i < pts.length; i++) {
        const [a, b, c] = [pts[i - 2]!, pts[i - 1]!, pts[i]!],
            ux = b.x - a.x,
            uz = b.z - a.z,
            wx = c.x - b.x,
            wz = c.z - b.z;
        bend += ux * wz - uz * wx;
        len += Math.hypot(ux, uz) * Math.hypot(wx, wz);
    }
    // Just let go of: no throw. Nobody should die of a twitch.
    if (best < 5 && tr.shaken < 0.45) return null;
    return {
        angle: clamp(Math.atan2(vx, -vz), -1.2, 1.2),
        power: clamp(Math.max((best - 6) / 66, tr.shaken * 0.3) + tr.shaken * 0.1),
        spin: clamp((len > 0 ? (bend / len) * 1.6 : 0) + vx / 60, -1, 1)
    };
}

export class Hand {
    hold: Hold | null = null;
    private pointer = -1;
    private trail: Trail = { pts: [], shaken: 0, now: 0 };
    private ray = new Raycaster();
    private sent = 0;
    private mouse: PointerEvent | null = null;
    private fidget = 0;
    private began = { x: 0, y: 0, t: 0 };
    /** A throw is being shown: nobody else may fidget with the die. */ locked = false;
    /** True once the player has thrown by hand. */ learned = false;
    constructor(
        private ctx: Ctx,
        private o: HandOpts
    ) {
        const el = ctx.stage.renderer.domElement;
        el.addEventListener("pointerdown", e => this.down(e));
        el.addEventListener("pointermove", e => this.move(e));
        el.addEventListener("pointerup", e => this.up(e, false));
        el.addEventListener("pointercancel", e => this.up(e, true));
    }
    private point(e: PointerEvent, y = this.o.y) {
        const r = this.ctx.stage.renderer.domElement.getBoundingClientRect();
        this.ray.setFromCamera(
            new Vector2(
                ((e.clientX - r.left) / r.width) * 2 - 1,
                1 - ((e.clientY - r.top) / r.height) * 2
            ),
            this.ctx.stage.camera
        );
        return this.ray.ray.intersectPlane(new Plane(UP, -y), V()) ?? V(0, y, 0);
    }
    private near(e: PointerEvent) {
        const r = this.ctx.stage.renderer.domElement.getBoundingClientRect(),
            p = this.o.target().clone().project(this.ctx.stage.camera);
        return (
            Math.hypot(
                r.left + ((p.x + 1) / 2) * r.width - e.clientX,
                r.top + ((1 - p.y) / 2) * r.height - e.clientY
            ) < (this.o.reach ?? 95)
        );
    }
    private down(e: PointerEvent) {
        const me = this.ctx.me();
        if (this.pointer >= 0) return;
        if (this.o.other?.("down", e, this.point(e))) {
            this.pointer = e.pointerId;
            this.mouse = e;
            this.ctx.stage.renderer.domElement.setPointerCapture(e.pointerId);
            return;
        }
        if (!me || !this.near(e)) return;
        if (!mayThrow(this.ctx, me)) return void this.o.poke?.();
        this.began = { x: e.clientX, y: e.clientY, t: e.timeStamp };
        this.pointer = e.pointerId;
        this.ctx.stage.renderer.domElement.setPointerCapture(e.pointerId);
        const now = this.ctx.clock.t;
        this.trail = { pts: [], shaken: 0, now: 0 };
        this.hold = {
            id: me,
            mine: true,
            at: this.point(e),
            vel: V(),
            shake: 0,
            since: now,
            seen: now
        };
        this.log(e);
        navigator.vibrate?.(8);
        this.o.grab?.(this.hold);
    }
    private log(e: PointerEvent) {
        const p = this.point(e),
            t = e.timeStamp / 1000,
            l = this.trail.pts,
            z = l[l.length - 1];
        // The last of the coalesced events is the event itself.
        if (z && (t <= z.t || (z.sx === e.clientX && z.sy === e.clientY))) {
            this.trail.now = Math.max(this.trail.now, t);
            return p;
        }
        this.trail.now = t;
        l.push({ t, x: p.x, z: p.z, sx: e.clientX, sy: e.clientY });
        while (l.length > 2 && t - l[0]!.t > 0.5) l.shift();
        // A change of direction is what makes a shake.
        const n = l.length;
        if (n > 2) {
            const [a, b, c] = [l[n - 3]!, l[n - 2]!, l[n - 1]!],
                ux = b.sx - a.sx,
                uy = b.sy - a.sy,
                wx = c.sx - b.sx,
                wy = c.sy - b.sy;
            if (ux * wx + uy * wy < 0) this.trail.shaken = Math.min(1, this.trail.shaken + 0.16);
        }
        return p;
    }
    private move(e: PointerEvent) {
        if (e.pointerId !== this.pointer) return;
        if (this.mouse) return void this.o.other?.("move", e, this.point(e));
        if (!this.hold) return;
        for (const c of e.getCoalescedEvents?.() ?? []) this.log(c);
        const p = this.log(e);
        const l = Math.hypot(p.x, p.z);
        if (l > 5.2) p.multiplyScalar(5.2 / l).setY(this.o.y);
        this.hold.at.copy(p);
    }
    private up(e: PointerEvent, cancelled: boolean) {
        if (e.pointerId !== this.pointer) return;
        this.pointer = -1;
        if (this.mouse) {
            this.mouse = null;
            this.o.other?.("up", e, this.point(e));
            return;
        }
        const h = this.hold,
            how = h && mayThrow(this.ctx, h.id);
        this.hold = null;
        if (!h) return;
        this.log(e);
        const b = this.began,
            tapped =
                !!this.o.tap &&
                !cancelled &&
                e.timeStamp - b.t < 350 &&
                Math.hypot(e.clientX - b.x, e.clientY - b.y) < 14,
            t =
                cancelled || !how
                    ? null
                    : !tapped
                      ? (this.o.read ?? readFlick)(this.trail, h)
                      : this.o.tap!(h)
                        ? {
                              angle: (Math.random() - 0.5) * 0.8,
                              power: 0.35 + Math.random() * 0.4,
                              spin: Math.random() * 2 - 1
                          }
                        : null;
        if (!t) {
            this.ctx.send({ t: "signal", kind: tapped ? "dice:tap" : "dice:drop" });
            if (!tapped) this.o.drop?.(h);
            return;
        }
        this.learned = true;
        navigator.vibrate?.(12);
        if (how === "toy") {
            const r: Roll = {
                die: 1 + Math.floor(Math.random() * 6),
                before: 0,
                bust: false,
                seed: Math.floor(Math.random() * 2 ** 31),
                throw: t
            };
            this.ctx.send({ t: "signal", kind: "dice:toy", data: r });
            this.o.release(t, h, r);
        } else {
            this.o.release(t, h, null);
            this.ctx.send({ t: "roll", throw: t });
        }
    }
    /** Something else took over, e.g. the turn ran out while I was still holding on. */
    cancel() {
        this.hold = null;
        if (!this.mouse) this.pointer = -1;
    }
    signal(from: string, kind: string, data: any) {
        if (from === this.ctx.me()) return;
        const num = (v: unknown, a: number, b: number) => clamp(Number(v) || 0, a, b);
        if (kind === "dice:hold") {
            if (!mayThrow(this.ctx, from)) return;
            const p = V(num(data?.x, -5, 5), num(data?.y, 0, 6), num(data?.z, -5, 5)).applyQuaternion(
                    seatTurn(this.ctx, from)
                ),
                now = this.ctx.clock.t;
            if (this.hold?.id !== from) {
                this.hold = { id: from, mine: false, at: p, vel: V(), shake: 0, since: now, seen: now };
                this.o.grab?.(this.hold);
            }
            this.hold.at.copy(p);
            this.hold.seen = now;
            this.hold.shake = num(data?.s, 0, 1);
        } else if ((kind === "dice:drop" || kind === "dice:tap") && this.hold?.id === from) {
            const h = this.hold;
            this.hold = null;
            if (kind === "dice:tap" && this.o.tap) this.o.tap(h);
            else this.o.drop?.(h);
        } else if (kind === "dice:toy" && mayThrow(this.ctx, from) === "toy") {
            this.hold = null;
            const t = data?.throw ?? {};
            this.o.toy(from, {
                die: Math.round(num(data?.die, 1, 6)),
                before: 0,
                bust: false,
                seed: num(data?.seed, 0, 2 ** 31),
                throw: {
                    angle: num(t.angle, -1.2, 1.2),
                    power: num(t.power, 0, 1),
                    spin: num(t.spin, -1, 1)
                }
            });
        }
    }
    /** Where someone's hand naturally hovers. */
    home(id: string) {
        return this.ctx.seat(id).inward.clone().multiplyScalar(-this.o.rest).setY(this.o.y);
    }
    update(dt: number, t: number) {
        const { ctx } = this,
            v = ctx.view();
        if (this.locked && this.hold && !this.hold.mine) this.hold = null;
        let h = this.hold;
        // Bots are nervous too: they pick the die up and rattle it now and then, the more the closer to 15.
        const p = v.players.find(x => x.id === v.turn);
        if (!this.locked && !h && p?.bot && p.id !== ctx.me() && v.phase === "playing" && !v.busy) {
            this.fidget += dt;
            if (this.fidget > 0.45) {
                h = this.hold = {
                    id: p.id,
                    mine: false,
                    at: this.home(p.id),
                    vel: V(),
                    shake: 0,
                    since: t,
                    seen: t
                };
                this.o.grab?.(h);
            }
        } else if (!h) this.fidget = 0;
        if (!h) return;
        const bot = !h.mine && v.players.find(x => x.id === h.id)?.bot && v.phase === "playing";
        if (bot) {
            h.seen = t;
            const a = t - h.since,
                r = risk(ctx),
                burst = clamp(Math.sin(a * (3.1 + r * 1.6) + 0.6) * 2.2 - 0.3) * (0.45 + r * 0.55),
                q = seatTurn(ctx, h.id);
            h.shake = burst;
            h.at.copy(this.home(h.id)).add(
                V(Math.sin(a * 31) * 0.28, Math.sin(a * 27 + 1) * 0.2, Math.cos(a * 34) * 0.3)
                    .multiplyScalar(burst)
                    .applyQuaternion(q)
            );
            if (v.busy || v.turn !== h.id) this.hold = null;
        } else if (h.mine) {
            this.trail.shaken = Math.max(0, this.trail.shaken - dt * 0.55);
            h.shake += (this.trail.shaken - h.shake) * Math.min(1, dt * 14);
            if (!mayThrow(ctx, h.id)) {
                this.cancel();
                this.o.drop?.(h);
                return;
            }
            if (t - this.sent > 0.08) {
                this.sent = t;
                const l = h.at.clone().applyQuaternion(seatTurn(ctx, h.id).invert()),
                    r = (n: number) => Math.round(n * 100) / 100;
                ctx.send({
                    t: "signal",
                    kind: "dice:hold",
                    data: { x: r(l.x), y: r(l.y), z: r(l.z), s: r(h.shake) }
                });
            }
        } else if (t - h.seen > 1.4) {
            this.hold = null;
            this.o.drop?.(h);
        }
    }
}

/** Runs along a finished throw, calling out each knock as it comes by. `rate` bends time, 1 = real. */
export class Playback {
    /** Time inside the throw. */ t: number;
    done = false;
    readonly finished: Promise<void>;
    private end!: () => void;
    private next = 0;
    constructor(
        readonly path: Path,
        readonly rate: (t: number) => number,
        readonly turnBy: Quaternion,
        readonly hit: (h: Hit, at: Vector3, i: number) => void,
        from = 0
    ) {
        this.t = from;
        while (path.hits[this.next] && path.hits[this.next]!.t < from) this.next++;
        this.finished = new Promise(r => (this.end = r));
    }
    advance(dt: number) {
        // Small bites, so a slow frame does not jump over the slow part.
        for (let left = dt; left > 1e-6 && !this.done;) {
            const s = Math.min(left, 1 / 240);
            this.t += s * this.rate(this.t);
            left -= s;
            const h = this.path.hits[this.next];
            if (h && h.t <= this.t)
                this.hit(h, V(h.x, h.y, h.z).applyQuaternion(this.turnBy), this.next++);
            if (this.t >= this.path.end) this.stop();
        }
    }
    stop() {
        this.t = this.path.end;
        this.done = true;
        this.end();
    }
    pose(p: Vector3, q: Quaternion) {
        const f = clamp(this.t * HZ, 0, this.path.n),
            i = Math.min(this.path.n - 1, Math.floor(f)),
            k = f - i,
            a = this.path.rows,
            o = i * 7;
        p.fromArray(a, o)
            .lerp(V().fromArray(a, o + 7), k)
            .applyQuaternion(this.turnBy);
        q.fromArray(a, o + 3)
            .slerp(new Quaternion().fromArray(a, o + 10), k)
            .premultiply(this.turnBy);
    }
}
export const restSpot = (plan: Plan, turnBy: Quaternion) =>
    V()
        .fromArray(plan.path.rows, plan.path.n * 7)
        .applyQuaternion(turnBy);

/** The plain pawns have no handle, so look for them. Any other seats simply will not jump. */
export class Pawns {
    private list: { m: Object3D; y: number; v: number }[] = [];
    private seen = 0;
    /** Raises them all, for a world whose floor is higher. */ lift = 0;
    constructor(private ctx: Ctx) {}
    /** Gives anyone who is not flattened their shape back. */
    unflat(is: (id: string) => boolean) {
        for (const p of this.ctx.view().players) if (!is(p.id)) this.at(p.id)?.scale.set(1, 1, 1);
    }
    private find() {
        const n = this.ctx.stage.scene.children.length;
        if (n === this.seen) return;
        this.seen = n;
        this.list = this.ctx.stage.scene.children
            .filter(o => o instanceof Mesh && o.geometry instanceof CapsuleGeometry)
            .map(m => ({ m, y: 0, v: 0 }));
    }
    at(id: string) {
        this.find();
        const p = this.ctx.seat(id).pos;
        return this.list.find(x => Math.hypot(x.m.position.x - p.x, x.m.position.z - p.z) < 0.3)?.m;
    }
    /** A knock at a place throws everyone a little in the air, the nearest most. */
    jolt(at: Vector3, power: number) {
        this.find();
        if (calm) return;
        for (const p of this.list) {
            const d = Math.hypot(p.m.position.x - at.x, p.m.position.z - at.z);
            p.v = Math.max(p.v, power * (0.35 + 1.4 / (1 + d * 0.5)));
        }
    }
    /** After the seats have placed them. */
    update(dt: number) {
        this.find();
        for (const p of this.list) {
            p.v -= 26 * dt;
            p.y += p.v * dt;
            if (p.y < 0) [p.y, p.v] = [0, 0];
            p.m.position.y += p.y + this.lift;
        }
    }
}

/** One line of help until the player has thrown by hand once. */
export function hint(ctx: Ctx, text: string, hand: Hand, at: () => Vector3) {
    const el = document.createElement("div");
    el.textContent = text;
    el.style.cssText =
        "position:absolute;left:0;top:0;pointer-events:none;font:600 15px/1.2 Bitter,Georgia,serif;white-space:nowrap;opacity:0;transition:opacity .3s;color:#fff;text-shadow:0 1px 6px #000c";
    ctx.stage.el.append(el);
    return (hide: boolean) => {
        const show = !hide && !hand.learned && !hand.hold && !!mayThrow(ctx, ctx.me());
        el.style.opacity = show ? "0.92" : "0";
        if (!show) return;
        const p = at().clone().project(ctx.stage.camera),
            r = ctx.stage.el;
        el.style.transform = `translate(${((p.x + 1) / 2) * r.clientWidth}px,${
            ((1 - p.y) / 2) * r.clientHeight
        }px) translate(-50%,0)`;
    };
}

/** Phones are tall: look at the table from higher up, so it fills more of the picture and the top face reads better. */
export function framing(ctx: Ctx, wide = V(0, 9.2, 11.2), tall = V(0, 12.6, 7.4)) {
    let was = "";
    return () => {
        const now = ctx.stage.camera.aspect < 0.8 ? "tall" : "wide";
        if (now === was) return;
        const s = {
            pos: (now === "tall" ? tall : wide).clone(),
            look: V(0, 0, now === "tall" ? 0.9 : 0.6),
            fov: 42
        };
        if (was) void ctx.rig.setHome(s, 400);
        else {
            ctx.rig.home = s;
            ctx.rig.snap(s);
        }
        was = now;
    };
}
