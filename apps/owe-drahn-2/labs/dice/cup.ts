/** Take b, "Becher": shake it, slam it, hold your breath, lift. */
import {
    CanvasTexture,
    CircleGeometry,
    Color,
    CylinderGeometry,
    Euler,
    Group,
    LatheGeometry,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    Quaternion,
    TorusGeometry,
    Vector2,
    Vector3,
    type DirectionalLight
} from "three";
import { bustChance, LIMIT } from "../../src/game/engine.ts";
import { aside, type Project } from "../../src/moments/aside.ts";
import { arrive, BEATS } from "../../src/moments/beats.ts";
import type { Act, Ctx } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import { Traces, type Wear } from "../../src/places/traces.ts";
import { STRIKES, strike } from "../../src/stage/audio.ts";
import { flat } from "./flat.ts";
import { calm, framing, Hand, Pawns, Playback, seatTurn, V } from "./kit.ts";
import {
    bake,
    BONE_PAINT,
    canvas,
    clamp,
    contactShadow,
    dieGeometry,
    dieMaterial,
    Dust,
    ENAMEL_PAINT,
    fbm,
    light,
    mix,
    OAK_PAINT,
    smooth,
    UP
} from "./look.ts";
import { CUP, cupBeats, cupSpot, mulberry, planCup, type Hit, type Roll } from "./sim.ts";

const S = CUP.size,
    /** Mouth, bottom and height of the cup. */ MOUTH = 1.3,
    BASE = 1.04,
    TALL = 2.15,
    SHAVE = [new Color("#d9b98a"), new Color("#a8794a"), new Color("#f0dcb6")],
    HALF = new Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI);
let key: DirectionalLight;
const FULL = 3.5;

export const larchWorld = (): Act => ({
    name: "dice-larch",
    init(ctx) {
        const { scene, quality } = ctx.stage,
            n = quality === "high" ? 1024 : 512;
        scene.background = new Color("#1b2320");
        key = light(ctx.stage, {
            ambient: "#232a28",
            env: 1,
            boxes: [
                { pos: [-4, 7, -5], size: 3, color: "#ffe7c4", power: 5 },
                { pos: [7, 4, 2], size: 2, color: "#b6d0c8", power: 1.6 },
                { pos: [-1, 3, 9], size: 2, color: "#ffdcb0", power: 3.4 }
            ],
            key: [-3.8, 10, -4.2],
            color: "#ffeccf",
            power: FULL
        });
        // Scrubbed larch: soft wood worn down between the hard rings, five boards.
        const warp = fbm(n, n, 3, 3, 3, 31),
            hair = fbm(n, n, 7, 170, 3, 32),
            spots = fbm(n, n, 9, 9, 4, 33),
            r = mulberry(8),
            boards = Array.from({ length: 6 }, () => [r() * 9, 0.92 + r() * 0.16, r()]);
        const wood = bake(n, n, (i, x, y) => {
            const v = (y / n) * 6,
                b = boards[Math.floor(v) % 6]!,
                f = v - Math.floor(v),
                ring = Math.sin((f * 2.2 + b[0]! + warp[i]! * (2.2 + b[2]! * 2) + (x / n) * 0.4) * 11),
                hard = smooth(0.25, 1, ring),
                gap = 1 - smooth(0, 0.014, Math.min(f, 1 - f)),
                t = (0.9 + (hair[i]! - 0.5) * 0.3 - hard * 0.13 + (spots[i]! - 0.5) * 0.16) * b[1]!,
                k = t * (1 - gap * 0.8);
            return [
                206 * k,
                (160 - hard * 16) * k,
                (106 - hard * 22) * k,
                120 + hard * 60 + hair[i]! * 60 - gap * 120
            ];
        });
        const top = new Mesh(
            new CircleGeometry(5, 80).rotateX(-Math.PI / 2),
            new MeshStandardMaterial({
                map: wood.map,
                bumpMap: wood.bump,
                bumpScale: 1.8,
                roughness: 0.68
            })
        );
        top.receiveShadow = true;
        const edge = new Mesh(
            new CylinderGeometry(5, 4.94, 0.42, 80, 1, true),
            new MeshStandardMaterial({ color: "#8a5f38", roughness: 0.75 })
        );
        edge.position.y = -0.21;
        edge.castShadow = edge.receiveShadow = true;
        const lip = new Mesh(
            new TorusGeometry(4.985, 0.03, 8, 120).rotateX(Math.PI / 2),
            new MeshStandardMaterial({ color: "#c49a66", roughness: 0.6 })
        );
        const floor = new Mesh(
            new CircleGeometry(60, 48).rotateX(-Math.PI / 2),
            new MeshStandardMaterial({ color: "#26322d", roughness: 0.95 })
        );
        floor.position.y = -0.8;
        floor.receiveShadow = true;
        scene.add(top, edge, lip, floor);
    }
});

function blobTexture() {
    const [c, g] = canvas(128, 128),
        m = g.createRadialGradient(64, 64, 20, 64, 64, 64);
    m.addColorStop(0, "rgba(0,0,0,1)");
    m.addColorStop(0.62, "rgba(0,0,0,.75)");
    m.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = m;
    g.fillRect(0, 0, 128, 128);
    return new CanvasTexture(c);
}

/** Modelled upside down, the way it hits the table: mouth at y 0, bottom up. */
function cupModel(high: boolean) {
    const g = new Group(),
        w = high ? 1024 : 512,
        h = w / 2,
        grain = fbm(w, h, 90, 50, 3, 41),
        patches = fbm(w, h, 6, 4, 4, 42),
        creases = fbm(w, h, 26, 16, 3, 43);
    const u = w / 1024;
    const hide = bake(
        w,
        h,
        i => {
            const c = Math.abs(creases[i]! - 0.5) * 9,
                line = 1 - smooth(0, 0.35, c),
                v = 0.74 + (patches[i]! - 0.5) * 0.75 + (grain[i]! - 0.5) * 0.3 - line * 0.16;
            return [138 * v, 48 * v, 30 * v, 128 + grain[i]! * 90 - line * 70];
        },
        g => {
            // Saddle stitch: a line round the mouth and the foot, and one seam up the side.
            const stitch = (x0: number, y0: number, x1: number, y1: number) => {
                const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / (15 * u));
                for (let i = 0; i < n; i++) {
                    const a = i / n,
                        b = (i + 0.62) / n;
                    for (const [o, col, lw] of [
                        [2.5, "rgba(20,5,2,.8)", 6],
                        [0, "#dcc190", 4]
                    ] as const) {
                        g.strokeStyle = col;
                        g.lineWidth = lw * u;
                        g.lineCap = "round";
                        g.beginPath();
                        g.moveTo(mix(x0, x1, a), mix(y0, y1, a) + o * u);
                        g.lineTo(mix(x0, x1, b), mix(y0, y1, b) + o * u);
                        g.stroke();
                    }
                }
            };
            g.fillStyle = "rgba(24,6,3,.55)";
            g.fillRect(0, 0.095 * h, w, 0.012 * h);
            g.fillRect(0, 0.86 * h, w, 0.012 * h);
            stitch(0, 0.07 * h, w, 0.07 * h);
            stitch(0, 0.9 * h, w, 0.9 * h);
            g.fillRect(0.247 * w, 0, 0.006 * w, h);
            stitch(0.238 * w, 0.11 * h, 0.238 * w, 0.85 * h);
            stitch(0.262 * w, 0.11 * h, 0.262 * w, 0.85 * h);
            // A band of stamped diamonds round the belly.
            for (let i = 0; i < 40; i++) {
                const x = ((i + 0.5) / 40) * w,
                    y = 0.5 * h,
                    s = 0.0115 * w;
                for (const [d, col] of [
                    [1.5, "rgba(255,170,120,.35)"],
                    [0, "rgba(34,9,5,.85)"]
                ] as const) {
                    g.fillStyle = col;
                    g.beginPath();
                    g.moveTo(x, y - s * 1.7 + d);
                    g.lineTo(x + s, y + d);
                    g.lineTo(x, y + s * 1.7 + d);
                    g.lineTo(x - s, y + d);
                    g.fill();
                }
            }
            g.fillStyle = "rgba(34,9,5,.8)";
            g.fillRect(0, 0.44 * h, w, 0.008 * h);
            g.fillRect(0, 0.553 * h, w, 0.008 * h);
        }
    );
    const pts = (p: number[][]) => p.map(q => new Vector2(q[0], q[1]));
    const skin = new Mesh(
        new LatheGeometry(
            pts([
                [MOUTH - 0.07, 0.0],
                [MOUTH + 0.02, 0.02],
                [MOUTH + 0.045, 0.09],
                [MOUTH + 0.015, 0.17],
                [mix(MOUTH, BASE, 0.3) - 0.01, TALL * 0.3],
                [mix(MOUTH, BASE, 0.65), TALL * 0.65],
                [BASE + 0.035, TALL * 0.9],
                [BASE + 0.05, TALL * 0.955],
                [BASE + 0.01, TALL - 0.02],
                [BASE - 0.09, TALL],
                [BASE - 0.13, TALL - 0.045],
                [0.001, TALL - 0.07]
            ]),
            high ? 72 : 40
        ),
        new MeshStandardMaterial({ map: hide.map, bumpMap: hide.bump, bumpScale: 2.6, roughness: 0.5 })
    );
    const felt = new Mesh(
        new LatheGeometry(
            pts([
                [0.001, TALL - 0.2],
                [BASE - 0.12, TALL - 0.2],
                [MOUTH - 0.11, 0.03],
                [MOUTH - 0.06, 0.0]
            ]),
            high ? 56 : 32
        ),
        new MeshStandardMaterial({ color: "#1f5a45", roughness: 1 })
    );
    skin.castShadow = felt.castShadow = true;
    skin.receiveShadow = felt.receiveShadow = true;
    g.add(skin, felt);
    return g;
}

export interface CupHost {
    /** Set the light, 0..1.2 of normal. Without it the cup dims the larch world's own lamp. */ dim?(
        k: number
    ): void;
    /** How far out it stands and rolls. Smaller leaves the rim of the table free. */ reach?: number;
    /** 0..1: how much the camera follows a risky roll. */ push?: number;
    /** The host frames the table. */ framed?: boolean;
}
/** What other acts may do with the cup. In `shared.cup`, treat as optional. */
export interface CupHandle {
    group: Group;
    /** Shakes itself once, to show how it is done. Ends early when somebody really takes it. */
    demo(ms: number): Promise<void>;
    /** Somebody holds it, or it is on the move. */ taken(): boolean;
}
export function cupDice(o: CupHost = {}): Act {
    const reach = o.reach ?? 3.35,
        shrink = reach / 3.35,
        push = o.push ?? 1;
    let level = FULL;
    /** All light changes go through here. */
    const glow = (i: number) => {
        level = i;
        if (o.dim) o.dim(i / FULL);
        else key.intensity = i;
    };
    /** The light over a while, unless something else happens to the table meanwhile. */
    const fade = (ctx: Ctx, ms: number, from: number, to: number) => {
        const my = run;
        return ctx.clock.tween(ms, k => my === run && glow(mix(from, to, k)));
    };
    const joy = { value: 0 },
        die = new Group(),
        cup = new Group();
    let hand: Hand,
        pawns: Pawns,
        dust: Dust,
        traces: Traces,
        shade: ReturnType<typeof contactShadow>,
        blob: Mesh<PlaneGeometry, MeshBasicMaterial>,
        /** Showing off, or jumping after a tap: seconds since it began and how long it takes. */
        demo: { t: number; s: number; done: () => void } | null = null,
        hop: { t: number; s: number } | null = null,
        tapped = -9,
        frame: () => void,
        /** The die rides along in the cup. */ inside = true,
        play: Playback | null = null,
        label = new Quaternion(),
        spot = V(),
        /** Little knocks from inside, springing back. */ nudge = V(),
        nudgeV = V(),
        rock = V(),
        rockV = V(),
        base = { p: V(), q: new Quaternion() },
        run = 0,
        carry: { from: Vector3; q: Quaternion; to: Vector3; t: number; ms: number } | null = null,
        rattle = V(),
        /** While the breath is held the thrower may lift by hand. */
        breath: {
            id: string;
            lift: number;
            y0: number;
            from: number;
            sent: number;
            open: boolean;
        } | null = null,
        power = 0,
        busy = false;
    /** Leans it to the side, as seen on the screen. */
    const tilt = (q: Quaternion, a: number) =>
        q.premultiply(new Quaternion().setFromAxisAngle(V(0, 0, 1), a));
    const upright = (yaw = 0) => new Quaternion().setFromAxisAngle(UP, yaw).multiply(HALF);
    /** Standing on its foot by a seat, ready to grab. The origin is the mouth, so it is up in the air. */
    const parked = (ctx: Ctx, id: string) =>
        ctx.seat(id).inward.clone().multiplyScalar(-reach).setY(TALL);
    const thump = (ctx: Ctx, at: Vector3, p: number, mine: boolean) => {
        strike(STRIKES.leather, 0.45 + p * 0.55, at.x / 6);
        strike(STRIKES.wood, 0.2 + p * 0.4, at.x / 6);
        dust.ring(
            at.clone().setY(0.04),
            Math.round(16 + p * 20),
            5 + p * 5,
            0.26,
            0.6,
            new Color("#e4cfa6"),
            0.2 + p * 0.16,
            MOUTH
        );
        traces.cup(at, MOUTH, p);
        pawns.jolt(at, 1.6 + p * 2.6);
        if (!calm) {
            ctx.rig.punch(V(0, -(0.16 + p * 0.3), 0));
            ctx.rig.shake(0.12 + p * 0.22);
        }
        if (mine) navigator.vibrate?.(Math.round(16 + p * 20));
    };
    /** A knock against the leather from inside. */
    const knock = (h: Hit, at: Vector3, mine: boolean) => {
        const p = clamp((h.j - 1) / 20),
            out = at.clone().sub(spot).setY(0);
        strike(h.wall ? STRIKES.leather : STRIKES.rattle, 0.15 + p * 0.6, at.x / 6);
        if (!h.wall && p > 0.12) traces.nick(at, p);
        if (calm) return;
        if (h.wall) nudgeV.addScaledVector(out.normalize(), 0.7 + p * 3);
        rockV.add(V(out.z, 0, -out.x).multiplyScalar(0.8 + p * 2.6));
        if (mine) navigator.vibrate?.(Math.round(3 + p * 10));
    };
    /** The nearest free spot from which it hides nothing of the die, now and when the camera is back home. */
    function beside(ctx: Ctx, bust: boolean) {
        const { camera, el } = ctx.stage,
            up = bust ? 2.7 : TALL;
        if (!o.reach) {
            const s = spot.clone().add(V(spot.x > 0.6 ? -2.5 : 2.5, 0, -0.5)),
                l = Math.hypot(s.x, s.z) / (reach + 0.35);
            return (l > 1 ? s.divideScalar(l) : s).setY(up);
        }
        const see =
                (cam: typeof camera): Project =>
                (x, y, z) => {
                    const v = V(x, y, z).project(cam);
                    return {
                        x: ((v.x + 1) / 2) * el.clientWidth,
                        y: ((1 - v.y) / 2) * el.clientHeight
                    };
                },
            // Where the camera goes after the close-up. The rig keeps a phone further away than asked for.
            { pos, look, home: rest } = ctx.rig,
            far = camera.position.distanceTo(look) / pos.distanceTo(look),
            home = camera.clone();
        home.position.copy(rest.look).addScaledVector(rest.pos.clone().sub(rest.look), far);
        home.fov = rest.fov ?? home.fov;
        home.lookAt(rest.look);
        home.updateProjectionMatrix();
        home.updateMatrixWorld();
        const s = aside({
            die: { x: die.position.x, z: die.position.z },
            views: [see(camera), see(home)],
            reach,
            r: MOUTH + 0.05,
            low: bust ? 2.3 : 0,
            high: bust ? 2.7 + TALL : TALL,
            // My own life die.
            keep: [{ x: 1.62, z: 4.12 }]
        });
        return V(s.x, up, s.z);
    }
    async function roll(id: string, e: Roll, ctx: Ctx) {
        busy = true;
        const my = ++run,
            r = bustChance(e.before),
            plan = planCup(e, r),
            turn = seatTurn(ctx, id),
            beats = cupBeats(r, plan.path.end),
            mine = id === ctx.me(),
            held = !!hand.hold,
            s = cupSpot(e.throw);
        const dead = () => my !== run;
        // Somebody was very quick after a death: the light has to come back all the same.
        if (level < FULL) void fade(ctx, 200, level, FULL);
        spot = V(s[0], 0, s[1])
            .multiplyScalar(shrink ** 1.6)
            .applyQuaternion(turn);
        power = e.throw.power;
        hand.cancel();
        carry = null;
        breath = null;
        inside = true;
        // Up, a last rattle, over, and down.
        const p0 = base.p.clone(),
            q0 = base.q.clone(),
            high = spot.clone().lerp(ctx.seat(id).pos.clone().setY(0), 0.22).setY(3.5),
            tilt = new Quaternion()
                .setFromAxisAngle(V(1, 0, 0).applyQuaternion(turn), -0.35)
                .multiply(upright());
        await ctx.clock.tween(held ? beats.shake * 0.55 : beats.shake, k => {
            if (dead()) return;
            base.p.lerpVectors(p0, high, k);
            base.p.x += Math.sin(k * 25) * 0.12 * (1 - k);
            base.q.slerpQuaternions(q0, tilt, k);
        });
        if (dead()) return;
        strike(STRIKES.whoosh, 0.7);
        const axis = V(1, 0, 0).applyQuaternion(turn),
            down = new Quaternion().setFromAxisAngle(UP, e.throw.spin * 0.8),
            // Over the far side, so the mouth never points at the table with nobody watching.
            half = new Quaternion().setFromAxisAngle(axis, -Math.PI * 0.62).multiply(tilt);
        await ctx.clock.tween(
            beats.slam,
            k => {
                if (dead()) return;
                base.p.lerpVectors(high, spot, k * k);
                base.p.y = mix(high.y, 0, k ** 3);
                if (k < 0.6) base.q.slerpQuaternions(tilt, half, k / 0.6);
                else base.q.slerpQuaternions(half, down, (k - 0.6) / 0.4);
            },
            ease.linear
        );
        if (dead()) return;
        base.p.copy(spot);
        base.q.copy(down);
        inside = false;
        const hard = clamp(0.35 + power * 0.3 + r * 0.45);
        thump(ctx, spot, hard, mine);
        label.fromArray(plan.label);
        play = new Playback(
            plan.path,
            () => 1,
            turn,
            (h, at) => knock(h, at.add(spot), mine)
        );
        if (r > 0 && !calm) {
            const h = ctx.rig.home;
            void ctx.rig.to(
                {
                    pos: h.pos.clone().lerp(spot.clone().add(V(0, 5.2, 4.6)), (0.3 + r * 0.45) * push),
                    look: h.look.clone().lerp(spot, (0.6 + r * 0.4) * push),
                    fov: (h.fov ?? 42) - 8 * r * push
                },
                beats.breath + beats.peek * 0.6,
                ease.inOut
            );
            void fade(ctx, beats.breath, FULL, FULL * (1 - 0.45 * r));
        }
        // Held breath. The thrower may take the cup and lift at their own pace, up to the deadline.
        const b = (breath = { id, lift: 0, y0: 0, from: 0, sent: 0, open: r > 0 }),
            far = spot.clone().add(V(0, 0, -MOUTH).applyQuaternion(turn)),
            pose = (a: number, up = 0) => {
                // Tips open towards the thrower: they see first, the others must read their face.
                const q = new Quaternion().setFromAxisAngle(axis, -a);
                base.p.copy(spot).sub(far).applyQuaternion(q).add(far);
                base.p.y += up;
                base.q.copy(q).multiply(down);
            };
        let t = 0;
        const limit = beats.breath + beats.peek,
            start = ctx.clock.t;
        while (t < limit && b.lift < 0.95) {
            await ctx.clock.wait(1);
            if (dead()) return;
            t = (ctx.clock.t - start) * 1000;
            const auto = smooth(beats.breath, limit, t) * 0.34 * (0.94 + 0.06 * Math.sin(t * 0.05)),
                settledYet = play?.done ?? true;
            pose(Math.max(auto, settledYet ? b.lift * 0.75 : 0) * 1.0);
        }
        b.open = false;
        breath = null;
        play?.stop();
        play?.pose(die.position, die.quaternion);
        die.position.add(spot);
        die.quaternion.multiply(label);
        die.quaternion.copy(flat(die.quaternion));
        // The edge that lies flattest says how it is turned.
        const side = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)]
            .map(v => v.applyQuaternion(die.quaternion))
            .sort((x, y) => Math.abs(x.y) - Math.abs(y.y))[0]!;
        traces.print(die.position, -Math.atan2(side.z, side.x), S, 7 - e.die, hard);
        play = null;
        // And off.
        const a0 = base.p.clone(),
            aq = base.q.clone(),
            stand = beside(ctx, e.bust);
        strike(STRIKES.whoosh, 0.35);
        const open = new Quaternion().setFromAxisAngle(axis, -1.3).multiply(down),
            endQ = e.bust
                ? new Quaternion().setFromAxisAngle(axis, -0.55).multiply(down)
                : upright(e.throw.spin);
        if (r > 0) void fade(ctx, 260, FULL * (1 - 0.45 * r), e.bust ? 2.2 : FULL);
        const flight = ctx.clock.tween(
            beats.lift + 130,
            k => {
                if (dead()) return;
                base.p.lerpVectors(a0, stand, smooth(0.05, 1, k));
                base.p.y = mix(a0.y, stand.y, k) + Math.sin(Math.PI * k) * 1.6;
                if (k < 0.5) base.q.slerpQuaternions(aq, open, smooth(0, 1, k / 0.5));
                else base.q.slerpQuaternions(open, endQ, smooth(0, 1, (k - 0.5) / 0.5));
            },
            ease.out
        );
        await ctx.clock.wait(beats.lift * 0.75);
        void flight.then(() => {
            if (dead() || e.bust) return;
            strike(STRIKES.leather, 0.3, stand.x / 6);
            strike(STRIKES.wood, 0.2, stand.x / 6);
            dust.ring(stand.clone().setY(0.03), 8, 2, 0.2, 0.4, new Color("#e4cfa6"), 0.12, BASE);
        });
        if (e.bust) await flight;
    }
    async function settled(e: Roll, ctx: Ctx) {
        const my = run,
            r = bustChance(e.before);
        if (e.bust) await lid(ctx);
        else if (e.die === 3) await free(ctx);
        // On fifteen the camera holds its breath as well, until the bell is quiet.
        else if (e.before + e.die === LIMIT && o.reach)
            await ctx.clock.wait(arrive(e.before, LIMIT) + BEATS.fifteen);
        else await ctx.clock.wait(210 + r * 260);
        if (my === run && r > 0) void ctx.rig.release(600);
    }
    /** "Deckel drauf": seen enough. The cup comes back down on it like a lid on a coffin. */
    async function lid(ctx: Ctx) {
        const my = run,
            q0 = base.q.clone(),
            p0 = base.p.clone(),
            up = spot.clone().setY(3.3);
        await ctx.clock.wait(BEATS.lid - 230);
        if (my !== run) return;
        await ctx.clock.tween(130, k => {
            if (my !== run) return;
            base.p.lerpVectors(p0, up, k);
            base.q.slerpQuaternions(q0, new Quaternion(), k);
        });
        await ctx.clock.tween(100, k => my === run && base.p.lerpVectors(up, spot, k), ease.in);
        if (my !== run) return;
        thump(ctx, spot, 1, false);
        strike(STRIKES.crack, 0.7, spot.x / 6);
        dust.chips(spot.clone().setY(0.05), 26, 6, 0.09, SHAVE);
        void fade(ctx, 70, level, 0.7).then(async () => {
            await ctx.clock.wait(450);
            if (my === run) await fade(ctx, 600, 0.7, FULL);
        });
        await ctx.clock.wait(100);
    }
    /** A free 3: the die hops for joy and the cup takes a bow. */
    async function free(ctx: Ctx) {
        const my = run,
            p0 = die.position.clone(),
            q0 = die.quaternion.clone();
        await ctx.clock.wait(60);
        strike(STRIKES.chime, 0.8, p0.x / 6);
        await ctx.clock.tween(
            420,
            k => {
                if (my !== run) return;
                die.position.y = p0.y + 4 * k * (1 - k) * 1.2;
                die.quaternion
                    .copy(q0)
                    .premultiply(new Quaternion().setFromAxisAngle(UP, -Math.PI * 2 * smooth(0, 1, k)));
                rock.x = Math.sin(k * Math.PI * 3) * 0.24 * (1 - k);
                joy.value = Math.sin(Math.PI * k) * 0.6;
            },
            ease.linear
        );
        if (my !== run) return;
        joy.value = 0;
        strike(STRIKES.wood, 0.6, p0.x / 6);
        dust.ring(p0.clone().setY(0.03), 14, 3, 0.26, 0.55, new Color("#4fa386"), 0.28, 0.4);
        if (!calm) ctx.rig.punch(V(0, -0.08, 0));
        await ctx.clock.wait(90);
    }
    /** The die drops into the cup and both go to whoever is next. */
    function goTo(ctx: Ctx, id: string, ms = 420) {
        busy = false;
        // Pushed over here by hand already.
        if (inside && !carry && base.p.distanceTo(parked(ctx, id)) < 0.8) return;
        carry = { from: base.p.clone(), q: base.q.clone(), to: parked(ctx, id), t: 0, ms };
        if (!inside) {
            const p0 = die.position.clone(),
                my = run;
            void ctx.clock
                .tween(
                    170,
                    k => {
                        if (my !== run || inside) return;
                        die.position.lerpVectors(p0, cup.position, k * k);
                        die.position.y = mix(p0.y, cup.position.y, k) + Math.sin(k * Math.PI) * 1.1;
                    },
                    ease.linear
                )
                .then(() => {
                    if (my !== run || inside) return;
                    inside = true;
                    strike(STRIKES.rattle, 0.4, cup.position.x / 6);
                });
        }
    }
    /** Straight across the table on its foot, at whoever has to go now, and into the edge in front of them. */
    async function shove(ctx: Ctx, id: string) {
        if (!inside) return goTo(ctx, id, BEATS.bump);
        const my = run,
            from = base.p.clone().setY(TALL),
            to = parked(ctx, id),
            still = () => my === run && !hand.hold,
            way = to.clone().sub(from),
            far = way.length(),
            dir = way.clone().normalize(),
            tip = new Quaternion(),
            axis = V(dir.z, 0, -dir.x),
            stand = (at: Vector3, lean: number) => {
                base.p.copy(at);
                base.q.copy(upright()).premultiply(tip.setFromAxisAngle(axis, lean));
            };
        carry = null;
        strike(STRIKES.scrape, clamp(0.45 + far * 0.1), from.x / 6);
        await ctx.clock.tween(
            BEATS.bump,
            k => still() && stand(from.clone().lerp(to, k), calm ? 0 : -0.1 * Math.sin(k * Math.PI)),
            // A short run-up, then it flies until the edge stops it.
            k => (k < 0.2 ? 2.5 * k * k : 0.1 + (k - 0.2) * 1.125)
        );
        if (!still()) return;
        strike(STRIKES.leather, 0.9, to.x / 6);
        strike(STRIKES.slam, 0.55, to.x / 6);
        strike(STRIKES.rattle, 0.6, to.x / 6, 0.06);
        dust.ring(to.clone().setY(0.03), 14, 3, 0.22, 0.45, new Color("#e4cfa6"), 0.16, BASE);
        const mine = id === ctx.me();
        if (!calm) {
            ctx.rig.punch(dir.clone().multiplyScalar(mine ? -0.5 : -0.18));
            if (mine) ctx.rig.shake(0.3);
        }
        const past = to.clone().addScaledVector(dir, 0.34);
        void ctx.clock.tween(
            300,
            k => {
                if (!still() || busy || carry) return;
                const s = Math.sin(Math.min(1, k * 1.25) * Math.PI) * (1 - k * 0.5);
                stand(to.clone().lerp(past, s), calm ? 0 : 0.16 * s);
            },
            ease.linear
        );
    }
    /** Somebody touched it: it jumps, and you hear that there is a die in it. */
    function jump() {
        if (busy || carry || hop) return;
        hop = { t: 0, s: 0.42 };
        const pan = base.p.x / 6;
        strike(STRIKES.leather, 0.3, pan);
        strike(STRIKES.rattle, 0.6, pan);
        strike(STRIKES.rattle, 0.4, pan, 0.12);
        strike(STRIKES.rattle, 0.5, pan, 0.3);
        strike(STRIKES.leather, 0.35, pan, 0.3);
    }
    const stopDemo = () => {
        demo?.done();
        demo = null;
    };
    const handle: CupHandle = {
        group: cup,
        demo: ms =>
            new Promise(done => {
                stopDemo();
                demo = { t: 0, s: ms / 1000, done };
            }),
        taken: () => busy || !!hand.hold || !!carry || !inside
    };
    return {
        name: "dice-cup",
        init(ctx) {
            const high = ctx.stage.quality === "high",
                body = new Mesh(
                    dieGeometry(S, high ? 48 : 28, { round: 0.1, pip: 0.1, deep: 0.3 }),
                    dieMaterial(S, OAK_PAINT, { joy }, 0.15)
                );
            body.castShadow = body.receiveShadow = true;
            die.add(body);
            die.quaternion.setFromEuler(new Euler(0, 0.4, 0));
            const model = cupModel(high),
                [skin, felt] = model.children as Mesh<LatheGeometry, MeshStandardMaterial>[];
            cup.add(model);
            // Every place has its own table, and the die has to stand out on it.
            const paints = { oak: OAK_PAINT, bone: BONE_PAINT, enamel: ENAMEL_PAINT };
            ctx.shared.dressDice = (
                d: { die: keyof typeof paints; skin?: string; felt?: string },
                wear?: Wear
            ) => {
                traces.dress(wear);
                body.material.dispose();
                body.material = dieMaterial(S, paints[d.die], { joy }, 0.15);
                skin!.material.color.set(d.skin ?? "#ffffff");
                felt!.material.color.set(d.felt ?? "#1f5a45");
            };
            base.p.set(0, TALL, 0);
            base.q.copy(upright());
            shade = contactShadow(S, 0.9, "#1a0b04");
            blob = new Mesh(
                new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
                new MeshBasicMaterial({
                    map: blobTexture(),
                    transparent: true,
                    depthWrite: false,
                    color: "#1a0b04"
                })
            );
            blob.position.y = 0.008;
            blob.renderOrder = 2;
            dust = new Dust(high ? 420 : 180, ctx.stage);
            traces = new Traces(!high);
            pawns = new Pawns(ctx);
            ctx.stage.scene.add(die, cup, shade.mesh, blob, dust.points, traces.root);
            ctx.shared.die = die;
            ctx.shared.cup = handle;
            hand = new Hand(ctx, {
                target: () => cup.position.clone().setY(cup.position.y - 0.9),
                y: 1.6,
                rest: reach,
                reach: 110,
                grab: () => {
                    carry = null;
                    strike(STRIKES.leather, 0.12);
                },
                drop: h => goTo(ctx, h.id, 220),
                tap(h) {
                    const again = h.mine && ctx.clock.t - tapped < 1.5;
                    tapped = again ? -9 : ctx.clock.t;
                    if (again) return true;
                    // The hand had begun to pull.
                    base.p.copy(parked(ctx, h.id));
                    base.q.copy(upright());
                    jump();
                    return false;
                },
                poke: () => inside && !hand.hold && jump(),
                read(tr, h) {
                    const now = tr.pts[tr.pts.length - 1]!,
                        old = tr.pts.find(p => tr.now - p.t < 0.1) ?? now,
                        dt = Math.max(0.02, tr.now - old.t),
                        vx = (now.x - old.x) / dt,
                        vz = (now.z - old.z) / dt,
                        fast = Math.hypot(vx, vz);
                    if (fast < 4 && tr.shaken < 0.3) return null;
                    // It lands under the hand, plus what the swing carries it.
                    const l = V(now.x, 0, now.z)
                            .add(V(vx, 0, vz).multiplyScalar(0.035))
                            .applyQuaternion(seatTurn(ctx, h.id).invert()),
                        d = Math.hypot(l.x, 3.4 - l.z);
                    return {
                        angle: clamp(Math.atan2(l.x, Math.max(0.4, 3.4 - l.z)), -1.1, 1.1),
                        power: clamp((d - 1.3) / 3.2),
                        spin: clamp(vx / 30, -1, 1)
                    };
                },
                release(_t, h, toy) {
                    if (toy)
                        void roll(h.id, toy, ctx)
                            .then(() => settled(toy, ctx))
                            .then(() => goTo(ctx, h.id));
                    // The server answers in a blink. Until then the cup is already on its way up.
                    else
                        carry = {
                            from: base.p.clone(),
                            q: base.q.clone(),
                            to: base.p.clone().setY(3.4),
                            t: 0,
                            ms: 160
                        };
                },
                toy: (id, r) =>
                    void roll(id, r, ctx)
                        .then(() => settled(r, ctx))
                        .then(() => goTo(ctx, id)),
                other(phase, e) {
                    const b = breath;
                    if (phase === "down") {
                        if (!b?.open || b.id !== ctx.me()) return false;
                        b.y0 = e.clientY;
                        b.from = b.lift;
                        return true;
                    }
                    if (!b?.open) return true;
                    if (phase === "move") b.lift = clamp(b.from + (b.y0 - e.clientY) / 150);
                    const now = ctx.clock.t;
                    if (now - b.sent > 0.07 || b.lift > 0.95) {
                        b.sent = now;
                        ctx.send({
                            t: "signal",
                            kind: "dice:peek",
                            data: { k: Math.round(b.lift * 100) / 100 }
                        });
                    }
                    return true;
                }
            });
            frame = o.framed ? () => undefined : framing(ctx);
            frame();
        },
        sync(view, ctx) {
            run++;
            busy = false;
            play?.stop();
            play = null;
            carry = breath = hop = null;
            stopDemo();
            inside = true;
            hand.cancel();
            joy.value = 0;
            glow(FULL);
            base.p.copy(view.turn ? parked(ctx, view.turn) : V(0, TALL, 0));
            base.q.copy(upright());
        },
        on: {
            rolled: (e, ctx) => roll(e.id, e, ctx),
            settled: (e, ctx) => settled(e, ctx),
            reset: () => void (busy = false),
            chose: (e, ctx) => shove(ctx, e.target),
            turn: (e, ctx) => goTo(ctx, e.id)
        },
        signal(from, kind, data: any, ctx) {
            if (kind === "dice:peek") {
                if (from !== ctx.me() && breath?.id === from) breath.lift = clamp(Number(data?.k) || 0);
            } else hand.signal(from, kind, data);
        },
        update(dt, t, ctx) {
            frame();
            hand.locked = busy;
            hand.update(dt, t);
            traces.tick(t);
            const h = hand.hold;
            if (demo && (h || busy)) stopDemo();
            if (h || busy) hop = null;
            if (h) {
                // The hand holds it by the belly: it lags behind and swings.
                const goal = h.at.clone().setY(h.at.y + 1.25),
                    v = goal.sub(base.p);
                h.vel.multiplyScalar(Math.exp(-dt * 24)).addScaledVector(v, dt * 760);
                base.p.addScaledVector(h.vel, dt);
                const lean = V(h.vel.z, 0, -h.vel.x).multiplyScalar(0.045),
                    a = Math.min(0.9, lean.length());
                const q = upright();
                if (a > 1e-3) q.premultiply(new Quaternion().setFromAxisAngle(lean.normalize(), a));
                base.q.slerp(q, 1 - Math.exp(-dt * 20));
                if (h.shake > 0.2 && Math.random() < dt * 26 * h.shake) {
                    strike(STRIKES.rattle, 0.18 + h.shake * 0.4, base.p.x / 6);
                    rattle
                        .set(Math.random() - 0.5, Math.random(), Math.random() - 0.5)
                        .multiplyScalar(h.shake);
                }
            } else if (carry) {
                carry.t = Math.min(1, carry.t + (dt * 1000) / carry.ms);
                const k = smooth(0, 1, carry.t),
                    d = Math.hypot(carry.to.x - carry.from.x, carry.to.z - carry.from.z);
                base.p.lerpVectors(carry.from, carry.to, k);
                base.p.y += Math.sin(Math.PI * k) * (0.2 + d * 0.16);
                base.q.slerpQuaternions(carry.q, upright(), smooth(0, 0.8, carry.t));
                if (carry.t >= 1) {
                    if (carry.to.y < TALL + 0.1) {
                        strike(STRIKES.leather, 0.2, base.p.x / 6);
                        dust.ring(
                            carry.to.clone().setY(0.03),
                            6,
                            1.6,
                            0.18,
                            0.4,
                            new Color("#e4cfa6"),
                            0.1,
                            BASE
                        );
                    }
                    carry = null;
                }
            }
            // Springs, so a knock from inside is felt outside.
            for (const [x, v] of [
                [nudge, nudgeV],
                [rock, rockV]
            ] as const) {
                v.addScaledVector(x, -dt * 900).multiplyScalar(Math.exp(-dt * 16));
                x.addScaledVector(v, dt);
            }
            cup.position.copy(base.p).add(nudge);
            cup.quaternion.copy(base.q);
            if (hop) {
                hop.t += dt;
                const k = hop.t / hop.s,
                    // One real jump and a small one after it.
                    y =
                        k < 0.7
                            ? Math.sin((k / 0.7) * Math.PI)
                            : 0.25 * Math.sin(((k - 0.7) / 0.3) * Math.PI);
                if (k >= 1) hop = null;
                else if (!calm) {
                    cup.position.y += y * 0.55;
                    tilt(cup.quaternion, Math.sin(k * 14) * 0.13 * (1 - k));
                    rattle.set(Math.sin(k * 31), 1, Math.cos(k * 27)).multiplyScalar(0.5 * y);
                }
            }
            if (demo) {
                demo.t += dt;
                const k = demo.t / demo.s;
                if (k >= 1) stopDemo();
                else {
                    // Up, three shakes, down again.
                    const up = smooth(0, 0.2, k) * (1 - smooth(0.82, 1, k)),
                        swing =
                            Math.sin(demo.t * 17) * smooth(0.18, 0.3, k) * (1 - smooth(0.68, 0.8, k));
                    cup.position.y += up * 0.9;
                    cup.position.x += swing * 0.42;
                    tilt(cup.quaternion, -swing * 0.24);
                    if (Math.abs(swing) > 0.5 && Math.random() < dt * 22) {
                        strike(STRIKES.rattle, 0.4, cup.position.x / 6);
                        rattle.set(Math.random() - 0.5, Math.random(), Math.random() - 0.5);
                    }
                }
            }
            const lean = rock.length();
            if (lean > 1e-4 && !inside)
                cup.quaternion.premultiply(
                    new Quaternion().setFromAxisAngle(
                        rock.clone().divideScalar(lean),
                        Math.min(0.3, lean)
                    )
                );
            if (play) {
                play.advance(dt);
                play.pose(die.position, die.quaternion);
                die.position.add(spot);
                die.quaternion.multiply(label);
            } else if (inside) {
                // On the bottom of the cup, thrown about by the shaking.
                rattle.multiplyScalar(Math.exp(-dt * 12));
                const sh = h?.shake ?? 0;
                die.position
                    .set(rattle.x * 0.5, TALL - 0.72 - Math.abs(rattle.y) * 0.8, rattle.z * 0.5)
                    .applyQuaternion(cup.quaternion)
                    .add(cup.position);
                if (sh > 0.1)
                    die.quaternion.premultiply(
                        new Quaternion().setFromAxisAngle(
                            V(Math.sin(t * 19), 0.4, Math.cos(t * 23)).normalize(),
                            sh * dt * 26
                        )
                    );
            }
            const low = Math.min(
                    cup.position.y,
                    V(0, TALL, 0).applyQuaternion(cup.quaternion).y + cup.position.y
                ),
                near = clamp(1 - low / 3.4);
            blob.position.x = cup.position.x + V(0, TALL / 2, 0).applyQuaternion(cup.quaternion).x;
            blob.position.z = cup.position.z + V(0, TALL / 2, 0).applyQuaternion(cup.quaternion).z;
            blob.scale.setScalar(MOUTH * 2.45 + (1 - near) * 1.6);
            blob.material.opacity = near ** 2 * 0.85;
            shade.mesh.visible = !inside;
            shade.update(die);
            dust.update(dt);
            pawns.update(dt);
        }
    };
}
