import { Raycaster, Plane, Vector2, Vector3 } from "three";
import { canOwe } from "../../../src/game/engine.ts";
import { ease } from "../../../src/stage/clock.ts";
import { sfx } from "./sfx.ts";
import { clamp, damp, type Beat, type Show } from "./show.ts";

const SIGNAL = "drahn";

/**
 * The gesture: grab something round and turn it down. Counter-clockwise, like opening a valve or lowering a volume knob.
 * `p` is how far it is turned, 0..1, whoever is turning: my finger, another player's (via signal) or the `owed` beat itself.
 * Takes scrub their whole world with it, so half a turn already is half the relief, and letting go takes it back.
 */
export class TurnDown {
    p = 0;
    grabbed = false;
    /** How hard the finger pushes against a wheel that has not given way yet, or the wrong way. -1..1 */
    strain = 0;
    onClack: (i: number, k: number) => void = () => {};
    private finger = 0;
    private last = 0;
    private sentAt = -1;
    private beating = false;
    private tooth = 0;
    private remote = { p: 0, until: -1 };
    private told = { p: 0, at: -9 };
    private ray = new Raycaster();
    private floor = new Plane(new Vector3(0, 1, 0), 0);
    private hit = new Vector3();
    constructor(
        private show: Show,
        readonly o: { turns: number; teeth: number; inner: number; outer: number; height?: number }
    ) {
        this.floor.constant = -(o.height ?? 0);
    }
    /** Radians the wheel has gone round. */
    get angle() {
        const n = this.p * this.o.teeth,
            i = Math.floor(n),
            f = n - i;
        // It sits in each notch, then jumps to the next.
        const notch =
            this.p >= 1
                ? 1
                : (i + (f < 0.62 ? f * 0.28 : 0.1736 + ((f - 0.62) / 0.38) * 0.8264)) / this.o.teeth;
        return notch * this.o.turns * Math.PI * 2 + this.strain * 0.05;
    }
    /** Whether my hand may turn it now. */
    get open() {
        const { ctx } = this.show,
            v = ctx.view();
        return !v.busy && !this.beating && this.sentAt < 0 && canOwe(v, ctx.me() ?? "");
    }
    /** Somebody at the table is turning it. */
    get turning() {
        return this.grabbed || this.remote.until > this.show.real || this.beating;
    }
    init() {
        const el = this.show.ctx.stage.renderer.domElement;
        el.addEventListener("pointerdown", e => {
            const a = this.at(e);
            if (!a || !this.open || a.r < this.o.inner || a.r > this.o.outer) return;
            this.grabbed = true;
            this.last = a.angle;
            this.finger = this.p * this.o.turns * Math.PI * 2;
            el.setPointerCapture(e.pointerId);
            sfx.clack(0, 0.4);
        });
        el.addEventListener("pointermove", e => {
            if (!this.grabbed) {
                if (e.pointerType === "mouse") {
                    const a = this.at(e);
                    el.style.cursor =
                        a && this.open && a.r >= this.o.inner && a.r <= this.o.outer ? "grab" : "";
                }
                return;
            }
            const a = this.at(e);
            if (!a || a.r < 0.7) return;
            let d = a.angle - this.last;
            d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
            this.last = a.angle;
            this.finger = clamp(this.finger + d, -0.5, this.o.turns * Math.PI * 2 * 1.2);
            el.style.cursor = "grabbing";
        });
        const drop = () => {
            this.grabbed = false;
            el.style.cursor = "";
        };
        el.addEventListener("pointerup", drop);
        el.addEventListener("pointercancel", drop);
    }
    private at(e: PointerEvent) {
        const r = (e.target as HTMLElement).getBoundingClientRect();
        this.ray.setFromCamera(
            new Vector2(
                ((e.clientX - r.left) / r.width) * 2 - 1,
                1 - ((e.clientY - r.top) / r.height) * 2
            ),
            this.show.ctx.stage.camera
        );
        const h = this.ray.ray.intersectPlane(this.floor, this.hit);
        return h && { r: Math.hypot(h.x, h.z), angle: Math.atan2(-h.z, h.x) };
    }
    signal(from: string, kind: string, data: unknown) {
        if (kind !== SIGNAL || from === this.show.ctx.me() || from !== this.show.ctx.view().turn)
            return;
        const p = clamp(Number(data) || 0);
        this.remote = { p, until: p > 0 ? this.show.real + 1.2 : -1 };
    }
    /** The rest of the turn, for a button press or a bot. Quick, but every tooth is there. */
    async finish(b: Beat, ms: number) {
        this.beating = true;
        this.grabbed = false;
        const from = this.p;
        if (from < 0.98)
            await b.tween(
                Math.max(180, ms * (1 - from)),
                k => this.move(from + (1 - from) * k),
                x => (x < 0.25 ? ease.in(x * 4) * 0.12 : 0.12 + ease.inOut((x - 0.25) / 0.75) * 0.88)
            );
        this.move(1);
        sfx.clunk();
    }
    /** Let it roll back to zero once the world has calmed down. */
    rewind(b: Beat, ms: number) {
        return b
            .tween(ms, k => (this.p = 1 - k))
            .then(() => {
                this.reset();
            });
    }
    reset() {
        this.p = this.finger = this.strain = this.tooth = 0;
        this.grabbed = this.beating = false;
        this.sentAt = this.remote.until = -1;
    }
    private move(p: number) {
        this.p = clamp(p);
        const i = Math.floor(this.p * this.o.teeth + 1e-6);
        if (i !== this.tooth) {
            sfx.clack(this.p, i > this.tooth ? 1 : 0.35);
            this.onClack(i, this.p);
            this.tooth = i;
        }
    }
    update() {
        const { rdt, real, ctx } = this.show;
        if (this.beating) return;
        const full = this.o.turns * Math.PI * 2,
            asked = this.finger / full;
        if (this.sentAt >= 0) {
            // The table never answered: the wheel comes back.
            if (real - this.sentAt > 2) this.reset();
            return;
        }
        if (this.grabbed && !this.open) this.grabbed = false;
        if (this.grabbed) {
            // Stiction: it strains first, then breaks loose, then follows with some weight.
            const loose = 0.055,
                want = asked < loose && this.p < 0.01 ? 0 : asked * 1.02;
            this.strain = damp(this.strain, this.p < 0.01 ? clamp(asked / loose, -1, 1) : 0, 18, rdt);
            this.move(damp(this.p, want, 13, rdt));
            if (this.p >= 0.985) {
                this.move(1);
                this.sentAt = real;
                this.grabbed = false;
                ctx.send({ t: "owe" });
            }
        } else {
            this.strain = damp(this.strain, 0, 14, rdt);
            const theirs = this.remote.until > real ? this.remote.p : 0;
            if (theirs > 0) this.move(damp(this.p, theirs, 9, rdt));
            else if (this.p > 0) this.move(Math.max(0, this.p - rdt * (0.35 + this.p * 1.5)));
            this.finger = this.p * full;
        }
        const now = this.grabbed ? this.p : 0;
        if (
            (now !== this.told.p && real - this.told.at > 0.09 && Math.abs(now - this.told.p) > 0.01) ||
            (this.grabbed && real - this.told.at > 0.6)
        ) {
            this.told = { p: now, at: real };
            ctx.send({ t: "signal", kind: SIGNAL, data: Math.round(now * 1000) / 1000 });
        }
    }
}
