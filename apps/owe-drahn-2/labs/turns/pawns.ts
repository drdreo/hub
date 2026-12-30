import {
    BoxGeometry,
    CapsuleGeometry,
    Color,
    Group,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    SphereGeometry,
    Vector3
} from "three";
import { LOOKS } from "../../src/acts/base/index.ts";
import type { Ctx } from "../../src/stage/act.ts";
import { mod, near, type Seats } from "./seats.ts";

/** One damped spring. */
export class Spring {
    v = 0;
    constructor(
        public x = 0,
        public to = x,
        public stiff = 16,
        public damp = 0.55
    ) {}
    set(x: number) {
        this.x = this.to = x;
        this.v = 0;
    }
    update(dt: number) {
        const n = Math.max(1, Math.ceil(dt * 120)),
            h = dt / n;
        for (let i = 0; i < n; i++) {
            this.v += (this.stiff ** 2 * (this.to - this.x) - 2 * this.damp * this.stiff * this.v) * h;
            this.x += this.v * h;
        }
        return this.x;
    }
}
const EYE = new SphereGeometry(0.2, 20, 14),
    PUPIL = new SphereGeometry(0.11, 14, 10),
    BODY = new CapsuleGeometry(0.62, 1.1, 8, 28),
    BAR = new BoxGeometry(0.3, 0.07, 0.05);

class Pawn {
    root = new Group();
    private tip = new Group();
    private turn = new Group();
    private open = new Group();
    private shut = new Group();
    private pupils: Mesh[] = [];
    /** >0 leans in to the table, <0 shrinks back. */ lean = new Spring(0, 0, 14, 0.45);
    hop = new Spring(0, 0, 15, 0.35);
    flop = new Spring(0, 0, 11, 0.5);
    yaw = new Spring(0, 0, 17, 0.7);
    squash = new Spring(0, 0, 18, 0.35);
    private peek = 0;
    constructor(
        look: number,
        readonly eyes: MeshBasicMaterial
    ) {
        const c = new Color(LOOKS[look % LOOKS.length]!).offsetHSL(0, 0.1, -0.06),
            body = new Mesh(BODY, new MeshStandardMaterial({ color: c, roughness: 0.5 }));
        body.position.y = 1.17;
        body.castShadow = body.receiveShadow = true;
        const dark = new MeshStandardMaterial({ color: "#15130f", roughness: 0.3 });
        for (const s of [-1, 1]) {
            const e = new Mesh(EYE, eyes),
                p = new Mesh(PUPIL, dark);
            e.position.set(s * 0.21, 1.72, 0.5);
            p.position.set(s * 0.2, 1.71, 0.65);
            this.pupils.push(p);
            this.open.add(e, p);
            for (const r of [-1, 1]) {
                const b = new Mesh(BAR, dark);
                b.position.set(s * 0.22, 1.72, 0.6);
                b.rotation.z = (r * Math.PI) / 4;
                this.shut.add(b);
            }
        }
        this.turn.add(body, this.open, this.shut);
        this.tip.add(this.turn);
        this.root.add(this.tip);
        this.root.position.y = -0.55;
    }
    /** Die knocks by: the dead look up for a moment, full of hope. */
    tease(sec = 0.45) {
        this.peek = sec;
    }
    update(dt: number, t: number, dead: boolean) {
        this.peek = Math.max(0, this.peek - dt);
        const peek = dead && this.peek > 0;
        this.flop.to = dead ? (peek ? 0.3 : 1) : 0;
        for (const s of [this.lean, this.hop, this.flop, this.yaw, this.squash]) s.update(dt);
        const out = dead && !peek;
        this.open.visible = !out;
        this.shut.visible = out;
        const breathe = dead ? 0 : Math.sin(t * 2.2 + this.root.id) * 0.012;
        this.tip.rotation.set(this.lean.x * 0.32, 0, this.flop.x * 1.42);
        this.tip.position.y = Math.max(0, this.hop.x) + this.flop.x * 0.5;
        this.turn.rotation.y = this.yaw.x;
        const q = this.squash.x + breathe - Math.max(0, -this.lean.x) * 0.16;
        this.turn.scale.set(1 - q * 0.5, 1 + q, 1 - q * 0.5);
        this.root.visible = true;
    }
}

/** Plain players that know one trick: everybody stares at whoever it is about. */
export class Pawns {
    readonly all = new Map<string, Pawn>();
    /** Shared, so a dark scene can let them glow. */
    readonly eyes = new MeshBasicMaterial({ color: new Color(1.5, 1.45, 1.35) });
    constructor(
        private ctx: Ctx,
        private seats: Seats
    ) {}
    sync() {
        const { players } = this.ctx.view();
        for (const [id, p] of this.all)
            if (!players.some(x => x.id === id)) {
                p.root.removeFromParent();
                this.all.delete(id);
            }
        for (const x of players)
            if (!this.all.has(x.id)) {
                const p = new Pawn(x.look, this.eyes);
                p.hop.x = 3;
                this.all.set(x.id, p);
                this.ctx.stage.scene.add(p.root);
            }
    }
    snap() {
        this.sync();
        for (const x of this.ctx.view().players) {
            const p = this.all.get(x.id)!;
            p.flop.set(x.lives > 0 ? 0 : 1);
            p.hop.set(0);
            p.lean.set(0);
        }
    }
    /** Where the face is in the world, for name tags and taps. */
    head(id: string, out = new Vector3()) {
        const s = this.seats.seat(id).pos,
            p = this.all.get(id);
        return out.copy(s).setY(1.5 - (p ? p.flop.x * 1.1 : 0));
    }
    /** `stare` = the direction everyone looks in, as a point on the table. */
    update(dt: number, t: number, stare: Vector3, active: string | null) {
        for (const x of this.ctx.view().players) {
            const p = this.all.get(x.id);
            if (!p) continue;
            const { pos, angle } = this.seats.seat(x.id);
            p.root.position.x = pos.x;
            p.root.position.z = pos.z;
            // I sit low, or I'd be in my own way.
            p.root.position.y = x.id === this.ctx.me() ? -1.15 : -0.55;
            // Local +Z faces the centre of the table.
            p.root.rotation.y = -angle - Math.PI / 2;
            const to = x.id === active ? new Vector3() : stare.clone();
            to.sub(pos);
            const world = Math.atan2(to.x, to.z),
                rel = mod(world - p.root.rotation.y + Math.PI) - Math.PI;
            p.yaw.to = near(Math.max(-1.45, Math.min(1.45, rel)), 0);
            p.update(dt, t, x.lives <= 0);
        }
    }
}
