import { PerspectiveCamera, Vector3 } from "three";
import { ease, type Clock, type Ease } from "./clock.ts";

export interface Shot {
    pos: Vector3;
    look: Vector3;
    fov?: number;
}

/** Owns the camera. Acts ask for shots and shakes, they never move the camera themselves. */
export class Rig {
    readonly pos = new Vector3();
    readonly look = new Vector3();
    fov = 42;
    /** The resting shot. Changing it moves the camera unless a cut is on. */
    home: Shot = { pos: new Vector3(0, 9.2, 11.2), look: new Vector3(0, 0, 0.6), fov: 42 };
    private held = false;
    private run = 0;
    private trauma = 0;
    private kick = new Vector3();
    constructor(
        readonly camera: PerspectiveCamera,
        private clock: Clock
    ) {
        this.snap(this.home);
    }
    snap(s: Shot) {
        this.run++;
        this.pos.copy(s.pos);
        this.look.copy(s.look);
        this.fov = s.fov ?? this.fov;
    }
    /** Move to a shot and hold it until `release`. */
    to(s: Shot, ms = 700, e: Ease = ease.inOut) {
        this.held = true;
        return this.move(s, ms, e);
    }
    release(ms = 900, e: Ease = ease.inOut) {
        this.held = false;
        return this.move(this.home, ms, e);
    }
    setHome(s: Shot, ms = 900) {
        this.home = s;
        return this.held ? Promise.resolve() : this.move(s, ms, ease.inOut);
    }
    /** 0..1. Adds up and fades by itself. */
    shake(amount: number) {
        this.trauma = Math.min(1, this.trauma + amount);
    }
    /** A short shove in a direction, springs back. */
    punch(v: Vector3) {
        this.kick.add(v);
    }
    private move(s: Shot, ms: number, e: Ease) {
        const run = ++this.run,
            p = this.pos.clone(),
            l = this.look.clone(),
            f = this.fov,
            to = s.fov ?? this.home.fov ?? 42;
        return this.clock.tween(
            ms,
            k => {
                if (run !== this.run) return;
                this.pos.lerpVectors(p, s.pos, k);
                this.look.lerpVectors(l, s.look, k);
                this.fov = f + (to - f) * k;
            },
            e
        );
    }
    update(dt: number, t: number) {
        this.trauma = Math.max(0, this.trauma - dt * 1.4);
        this.kick.multiplyScalar(Math.exp(-dt * 9));
        const c = this.camera,
            a = this.trauma ** 2,
            n = (k: number) => Math.sin(t * 37 * k + k * 9) * Math.cos(t * 23 * k);
        // Keep the whole table in frame on narrow phones.
        const pull = Math.max(1, 1.18 / Math.max(0.42, c.aspect)) ** 0.82;
        c.position.copy(this.look).addScaledVector(this.kick, 1);
        c.position.addScaledVector(this.pos.clone().sub(this.look), pull);
        c.position.x += n(1) * a * 0.5;
        c.position.y += n(1.3) * a * 0.5;
        c.lookAt(this.look);
        c.rotateZ(n(0.8) * a * 0.05);
        if (c.fov !== this.fov) {
            c.fov = this.fov;
            c.updateProjectionMatrix();
        }
    }
}
