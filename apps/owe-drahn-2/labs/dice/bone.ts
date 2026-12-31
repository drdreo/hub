/** Take a, "Bone": an old bone die on a slate, and nothing between you and the knock. */
import {
    CircleGeometry,
    Color,
    CanvasTexture,
    CylinderGeometry,
    Euler,
    Group,
    LatheGeometry,
    Mesh,
    MeshStandardMaterial,
    Quaternion,
    SRGBColorSpace,
    Vector2,
    Vector3,
    type DirectionalLight
} from "three";
import { bustChance, type GameEvent } from "../../src/game/engine.ts";
import type { Act, Ctx } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import { flat } from "./flat.ts";
import { STRIKES, strike } from "../../src/stage/audio.ts";
import { calm, framing, Hand, hint, mayThrow, Pawns, Playback, restSpot, seatTurn, V } from "./kit.ts";
import {
    bake,
    BONE_PAINT,
    canvas,
    clamp,
    contactShadow,
    dieGeometry,
    dieMaterial,
    Dust,
    fbm,
    light,
    Marks,
    mix,
    smooth,
    UP
} from "./look.ts";
import { BONE, boneLaunch, boneRate, mulberry, planBone, RIM, type Hit, type Roll } from "./sim.ts";

const S = BONE.size,
    CHALK = [new Color("#9aa3a6"), new Color("#c9cdc9"), new Color("#6d7577")],
    BONECHIP = [new Color("#d9c69c"), new Color("#a98c5c"), new Color("#8b949a")];
let key: DirectionalLight;

export const slateWorld = (): Act => ({
    name: "dice-slate",
    init(ctx) {
        const { scene, quality } = ctx.stage,
            n = quality === "high" ? 1024 : 512;
        scene.background = new Color("#110e0c");
        key = light(ctx.stage, {
            ambient: "#1b1d20",
            env: 0.85,
            boxes: [
                { pos: [-5, 6, -6], size: 3, color: "#ffe2b8", power: 5 },
                { pos: [7, 5, 1], size: 2.2, color: "#a9c4d8", power: 2.2 },
                { pos: [0, 3, 9], size: 2, color: "#ffd9ad", power: 0.8 }
            ],
            key: [-4.5, 10, -3.6],
            color: "#fff0dc",
            power: 3.7
        });
        // Slate splits in sheets, so the height comes in steps.
        const big = fbm(n, n, 4, 5, 5, 3),
            fine = fbm(n, n, 60, 60, 3, 5),
            streak = fbm(n, n, 6, 90, 3, 9);
        const slate = bake(
            n,
            n,
            i => {
                const h = big[i]! * 7,
                    f = h - Math.floor(h),
                    step = Math.floor(h) + smooth(0.86, 1, f),
                    lip = smooth(0.8, 0.95, f) * (1 - smooth(0.95, 1, f)),
                    v =
                        0.78 +
                        step * 0.045 +
                        (fine[i]! - 0.5) * 0.34 +
                        (streak[i]! - 0.5) * 0.18 +
                        lip * 0.12;
                const warm = smooth(0.52, 0.75, big[i]!) * 9;
                return [
                    24 * v + warm * 0.7,
                    35 * v + warm * 0.4,
                    46 * v,
                    40 + step * 22 + fine[i]! * 40
                ];
            },
            g => {
                const r = mulberry(4);
                g.lineCap = "round";
                for (let k = 0; k < 260; k++) {
                    const x = r() * n,
                        y = r() * n,
                        a = r() * 6.3,
                        l = r() ** 3 * n * 0.16;
                    g.strokeStyle = `rgba(190,200,202,${0.03 + r() * 0.07})`;
                    g.lineWidth = (0.5 + r()) * (n / 1024);
                    g.beginPath();
                    g.moveTo(x, y);
                    g.quadraticCurveTo(
                        x + Math.cos(a + 0.2) * l * 0.5,
                        y + Math.sin(a + 0.2) * l * 0.5,
                        x + Math.cos(a) * l,
                        y + Math.sin(a) * l
                    );
                    g.stroke();
                }
                // Where a hundred years of throws have rubbed it grey.
                const m = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n * 0.42);
                m.addColorStop(0, "rgba(150,170,180,.09)");
                m.addColorStop(1, "rgba(150,160,162,0)");
                g.fillStyle = m;
                g.fillRect(0, 0, n, n);
            }
        );
        const top = new Mesh(
            new CircleGeometry(BONE.wall + 0.06, 72).rotateX(-Math.PI / 2),
            new MeshStandardMaterial({
                map: slate.map,
                bumpMap: slate.bump,
                bumpScale: 2.2,
                roughness: 0.62
            })
        );
        top.receiveShadow = true;
        // A turned pear-wood ring to knock against.
        const ring = fbm(n, n / 4, 5, 26, 4, 21),
            pores = fbm(n, n / 4, 120, 40, 2, 22);
        const wood = bake(n, n / 4, i => {
            const g = Math.sin(ring[i]! * 46) * 0.5 + 0.5,
                v = 0.62 + g * 0.22 + (pores[i]! - 0.5) * 0.3;
            return [148 * v, 84 * v, 48 * v, 110 + g * 50 + pores[i]! * 60];
        });
        wood.map.repeat.set(4, 1);
        wood.bump.repeat.set(4, 1);
        const W = BONE.wall,
            rim = new Mesh(
                new LatheGeometry(
                    [
                        [W, -0.02],
                        [W, RIM - 0.14],
                        [W + 0.03, RIM - 0.05],
                        [W + 0.1, RIM],
                        [W + 0.2, RIM - 0.02],
                        [W + 0.3, RIM - 0.12],
                        [W + 0.36, RIM - 0.3],
                        [W + 0.34, 0.12],
                        [W + 0.42, 0.04],
                        [W + 0.44, -0.1],
                        [W + 0.36, -0.26]
                    ]
                        .reverse()
                        .map(p => new Vector2(p[0], p[1])),
                    112
                ),
                new MeshStandardMaterial({
                    map: wood.map,
                    bumpMap: wood.bump,
                    bumpScale: 1.4,
                    roughness: 0.42
                })
            );
        rim.castShadow = rim.receiveShadow = true;
        const foot = new Mesh(
            new CylinderGeometry(W + 0.3, W + 0.1, 0.5, 72),
            new MeshStandardMaterial({ color: "#1d120b", roughness: 0.8 })
        );
        foot.position.y = -0.4;
        const floor = new Mesh(
            new CircleGeometry(70, 48).rotateX(-Math.PI / 2),
            new MeshStandardMaterial({ color: "#221a15", roughness: 0.95 })
        );
        floor.position.y = -0.8;
        floor.receiveShadow = true;
        scene.add(top, rim, foot, floor);
    }
});

/** Cracks that run through the slate where someone died. */
function crackTexture() {
    const N = 512,
        [c, g] = canvas(N, N),
        r = mulberry(12);
    g.lineCap = "round";
    const run = (x: number, y: number, a: number, l: number, w: number) => {
        while (l > 0 && w > 0.4) {
            const s = 6 + r() * 14,
                nx = x + Math.cos(a) * s,
                ny = y + Math.sin(a) * s;
            for (const [o, col, k] of [
                [1.6, "rgba(196,206,208,.55)", 0.7],
                [0, "rgba(4,4,5,.96)", 1]
            ] as const) {
                g.strokeStyle = col;
                g.lineWidth = w * k;
                g.beginPath();
                g.moveTo(x + o, y + o);
                g.lineTo(nx + o, ny + o);
                g.stroke();
            }
            if (r() < 0.2)
                run(nx, ny, a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.6), l * 0.45, w * 0.55);
            a += (r() - 0.5) * 0.7;
            [x, y] = [nx, ny];
            l -= s;
            w *= 0.965;
        }
    };
    for (let i = 0; i < 9; i++) run(N / 2, N / 2, (i / 9) * 6.283 + r() * 0.5, 90 + r() * 150, 6.5);
    const m = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, 60);
    m.addColorStop(0, "rgba(5,5,6,.85)");
    m.addColorStop(1, "rgba(5,5,6,0)");
    g.fillStyle = m;
    g.fillRect(0, 0, N, N);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
}
function scuffTexture() {
    const [c, g] = canvas(128, 32),
        r = mulberry(5);
    g.lineCap = "round";
    for (let i = 0; i < 9; i++) {
        const y = 16 + (r() - 0.5) * 16,
            x = 6 + r() * 50,
            l = 20 + r() * 60;
        g.strokeStyle = `rgba(214,220,218,${0.35 + r() * 0.6})`;
        g.lineWidth = 0.8 + r() * 2.4;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(Math.min(124, x + l), y + (r() - 0.5) * 4);
        g.stroke();
    }
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    return t;
}

export function boneDice(): Act {
    const joy = { value: 0 },
        die = new Group(),
        qGoal = new Quaternion();
    let hand: Hand,
        pawns: Pawns,
        dust: Dust,
        scuffs: Marks,
        cracks: Marks,
        shade: ReturnType<typeof contactShadow>,
        help: (hide: boolean) => void,
        frame: () => void,
        play: Playback | null = null,
        label = new Quaternion(),
        // Difference between where the die really was and where the throw begins; melts away in the air.
        offP = V(),
        offQ = new Quaternion(),
        melt = 0,
        pending: {
            t: number;
            launch: ReturnType<typeof boneLaunch>;
            turn: Quaternion;
            axis: Vector3;
            at: number;
        } | null = null,
        hop: {
            from: Vector3;
            to: Vector3;
            q0: Quaternion;
            q1: Quaternion;
            t: number;
            ms: number;
            h: number;
        } | null = null,
        vel = V(),
        last = V(),
        speed = 1,
        run = 0,
        busy = false;
    const seatSpot = (ctx: Ctx, id: string) =>
        ctx
            .seat(id)
            .inward.clone()
            .multiplyScalar(-3.45)
            .setY(S / 2);
    function knock(ctx: Ctx, h: Hit, at: Vector3, mine: boolean) {
        const p = clamp((h.j - 1) / 21),
            pan = at.x / 6;
        strike(h.wall ? STRIKES.rim : STRIKES.slate, 0.12 + p * 0.9, pan);
        const dir = vel.clone().setY(0);
        if (!h.wall) {
            dust.ring(
                at.clone().setY(0.02),
                Math.round(3 + p * 12),
                1 + p * 3.4,
                0.16 + p * 0.2,
                0.5,
                CHALK[0]!,
                0.1 + p * 0.22
            );
            if (p > 0.12)
                dust.chips(
                    at,
                    Math.round(p * 13),
                    2.5 + p * 4,
                    0.05 + p * 0.03,
                    CHALK,
                    dir.multiplyScalar(0.25)
                );
            if (p > 0.08) {
                const a = -Math.atan2(vel.z, vel.x);
                scuffs.add(at.x, at.z, a + (Math.random() - 0.5) * 0.5, 0.18 + p * 0.5, 0.1 + p * 0.12);
            }
        } else dust.chips(at, Math.round(2 + p * 7), 2 + p * 2, 0.05, BONECHIP);
        if (!calm) {
            // The camera is nudged away from the knock, never more than you would nod.
            ctx.rig.punch(
                h.wall
                    ? at
                          .clone()
                          .setY(0)
                          .normalize()
                          .multiplyScalar(0.06 + p * 0.22)
                    : V(0, -(0.02 + p * 0.17), 0).addScaledVector(vel, 0.0012)
            );
            if (p > 0.35) ctx.rig.shake(p * 0.16);
        }
        pawns.jolt(at, p * 2.6);
        if (mine) navigator.vibrate?.(Math.round(3 + p * 16));
    }
    function kill(ctx: Ctx, at: Vector3) {
        const p = at.clone().setY(0);
        cracks.add(p.x, p.z, Math.random() * 6, 5.4, 5.4);
        strike(STRIKES.crack, 1, at.x / 6);
        dust.ring(p.clone().setY(0.05), 70, 11, 0.42, 1, CHALK[0]!, 0.17, 0.75);
        dust.chips(p, 44, 7.5, 0.12, [...CHALK, new Color("#2b3034"), new Color("#2b3034")]);
        pawns.jolt(at, 5);
        if (!calm) {
            ctx.rig.punch(V(0, -0.75, -0.2));
            ctx.rig.shake(0.55);
        }
        const i = key.intensity;
        void ctx.clock
            .tween(90, k => (key.intensity = mix(i, 0.9, k)), ease.out)
            .then(() => ctx.clock.wait(700))
            .then(() => ctx.clock.tween(900, k => (key.intensity = mix(0.9, 3.7, k))));
    }
    async function roll(id: string, e: Roll, ctx: Ctx) {
        busy = true;
        const my = ++run,
            r = bustChance(e.before),
            plan = planBone(e, r),
            turn = seatTurn(ctx, id);
        hop = null;
        let from = 0;
        const own = pending;
        pending = null;
        if (own) from = Math.min(own.t, (plan.path.hits[0]?.t ?? 0.2) - 0.01);
        else {
            // Someone else, or the button: a short swing back, so the eye is there when it goes.
            const L = boneLaunch(e.throw),
                p0 = die.position.clone(),
                q0 = die.quaternion.clone(),
                p1 = V()
                    .fromArray(L.p)
                    .add(V(0, 0.2, 0.35))
                    .applyQuaternion(turn),
                q1 = q0
                    .clone()
                    .premultiply(
                        new Quaternion().setFromAxisAngle(V(1, 0, 0).applyQuaternion(turn), 0.9)
                    );
            await ctx.clock.tween(
                hand.hold ? 80 : 130,
                k => {
                    if (my !== run) return;
                    die.position.lerpVectors(p0, p1, k);
                    die.quaternion.slerpQuaternions(q0, q1, k);
                },
                ease.inOut
            );
            if (my !== run) return;
        }
        hand.cancel();
        strike(STRIKES.whoosh, 0.3 + e.throw.power * 0.6);
        label.fromArray(plan.label);
        const goal = restSpot(plan, turn),
            killAt = e.bust ? plan.path.hits.findIndex(h => h.t > plan.path.tip) : -1;
        const boom = () => (killed ||= (kill(ctx, goal), true));
        let killed = false,
            pushed = false;
        const rate = boneRate(plan, e.bust);
        play = new Playback(
            plan.path,
            t => {
                if (r > 0 && !pushed && t > plan.path.tip - 0.45 && !calm) {
                    pushed = true;
                    const h = ctx.rig.home;
                    void ctx.rig.to(
                        {
                            pos: h.pos.clone().lerp(goal.clone().add(V(0, 5.6, 3.6)), 0.3 + r * 0.5),
                            look: h.look.clone().lerp(goal, 0.5 + r * 0.45),
                            fov: 42 - 9 * r
                        },
                        650 + 900 * r,
                        ease.inOut
                    );
                }
                return rate(t);
            },
            turn,
            (h, at, i) => {
                knock(ctx, h, at, id === ctx.me());
                if (i === killAt) boom();
            },
            from
        );
        const p = V(),
            q = new Quaternion();
        play.pose(p, q);
        q.multiply(label);
        offP = die.position.clone().sub(p);
        offQ = q.invert().multiply(die.quaternion);
        melt = 1;
        const mine = play;
        await mine.finished;
        if (my !== run) return;
        play = null;
        if (e.bust) boom();
        // The body is within a hundredth of a degree of flat here; this only removes that last rounding.
        qGoal.copy(flat(die.quaternion));
    }
    async function settled(e: Roll, ctx: Ctx) {
        const my = run,
            r = bustChance(e.before);
        if (e.die === 3) await free(ctx);
        else await ctx.clock.wait(e.bust ? 620 : 170 + r * 420);
        if (my === run && r > 0) void ctx.rig.release(e.bust ? 700 : 520);
    }
    /** A 3 costs nothing, and the die knows it: one skip in the air, once around, and back on its feet. */
    async function free(ctx: Ctx) {
        const my = run,
            p0 = die.position.clone(),
            q0 = die.quaternion.clone(),
            q = new Quaternion();
        strike(STRIKES.chime, 0.8, p0.x / 6);
        dust.ring(p0.clone().setY(0.03), 9, 2, 0.25, 0.5, CHALK[0]!, 0.18);
        await ctx.clock.tween(
            430,
            k => {
                if (my !== run) return;
                die.position.y = p0.y + 4 * k * (1 - k) * 1.05;
                die.quaternion
                    .copy(q0)
                    .premultiply(q.setFromAxisAngle(UP, -Math.PI * 2 * smooth(0, 1, k)));
                joy.value = Math.sin(Math.PI * Math.min(1, k * 1.05)) * 0.75;
            },
            ease.linear
        );
        if (my !== run) return;
        joy.value = 0;
        strike(STRIKES.slate, 0.5, p0.x / 6);
        dust.ring(p0.clone().setY(0.03), 14, 3, 0.3, 0.6, new Color("#5fae93"), 0.3);
        if (!calm) ctx.rig.punch(V(0, -0.09, 0));
        await ctx.clock.wait(110);
    }
    function goTo(ctx: Ctx, id: string, ms = 330) {
        busy = false;
        const to = seatSpot(ctx, id);
        const d = die.position.distanceTo(to),
            // It keeps the last number up on the way, so nobody has to remember it.
            q1 = flat(die.quaternion, d > 0.4 ? Math.PI / 2 : 0);
        hop = {
            from: die.position.clone(),
            to,
            q0: die.quaternion.clone(),
            q1,
            t: 0,
            ms: d < 0.4 ? 160 : ms,
            h: 0.25 + d * 0.16
        };
    }
    return {
        name: "dice-bone",
        init(ctx) {
            const high = ctx.stage.quality === "high",
                body = new Mesh(
                    dieGeometry(S, high ? 56 : 32, { round: 0.085, pip: 0.082, deep: 0.55 }),
                    dieMaterial(S, BONE_PAINT, { joy }, 0.25)
                );
            body.castShadow = true;
            body.receiveShadow = true;
            die.add(body);
            die.position.set(0, S / 2, 1.4);
            die.quaternion.setFromEuler(new Euler(0, 0.5, 0));
            shade = contactShadow(S, 0.95);
            dust = new Dust(high ? 420 : 180, ctx.stage);
            scuffs = new Marks(high ? 260 : 120, scuffTexture(), 0.6, 0.003, BONE.wall);
            cracks = new Marks(8, crackTexture(), 1, 0.0045, BONE.wall);
            pawns = new Pawns(ctx);
            ctx.stage.scene.add(die, shade.mesh, dust.points, scuffs.mesh, cracks.mesh);
            ctx.shared.die = die;
            hand = new Hand(ctx, {
                target: () => die.position,
                y: 1.35,
                rest: 3.5,
                grab: () => {
                    hop = null;
                    strike(STRIKES.slate, 0.12);
                },
                drop: h => goTo(ctx, h.id, 200),
                release: (t, h, toy) => {
                    const turn = seatTurn(ctx, h.id);
                    pending = {
                        t: 0,
                        launch: boneLaunch(t),
                        turn,
                        axis: V(-Math.cos(t.angle), t.spin * 0.7, -Math.sin(t.angle))
                            .applyQuaternion(turn)
                            .normalize(),
                        at: ctx.clock.t
                    };
                    last.copy(die.position);
                    if (toy)
                        void roll(h.id, toy, ctx)
                            .then(() => settled(toy, ctx))
                            .then(() => (busy = false));
                },
                toy: (id, r) =>
                    void roll(id, r, ctx)
                        .then(() => settled(r, ctx))
                        .then(() => (busy = false))
            });
            frame = framing(ctx);
            frame();
            help = hint(ctx, "Grab it. Flick it.", hand, () =>
                die.position.clone().add(V(0, -0.3, 0.9))
            );
        },
        sync(view, ctx) {
            run++;
            busy = false;
            play?.stop();
            play = pending = hop = null;
            melt = 0;
            hand.cancel();
            key.intensity = 3.7;
            if (view.turn) {
                die.position.copy(seatSpot(ctx, view.turn));
                die.quaternion.copy(flat(die.quaternion));
            }
        },
        on: {
            rolled: (e, ctx) => roll(e.id, e, ctx),
            settled: (e, ctx) => settled(e, ctx),
            started: () => {
                cracks.clear();
                scuffs.clear();
            },
            reset: () => void (busy = false),
            turn(e: Extract<GameEvent, { type: "turn" }>, ctx) {
                goTo(ctx, e.id);
            }
        },
        signal: (from, kind, data) => hand.signal(from, kind, data),
        update(dt, t, ctx) {
            frame();
            hand.locked = busy;
            hand.update(dt, t);
            const h = hand.hold;
            speed = play ? play.rate(play.t) : 1;
            if (pending) {
                // Mine is already flying. If the answer is slow, the flight stretches rather than stops.
                const first = 0.16;
                pending.t += dt * Math.max(0.03, 1 - (pending.t / first) ** 3);
                const L = pending.launch,
                    s = pending.t,
                    g = V(
                        L.p[0]! + L.v[0]! * s,
                        L.p[1]! + L.v[1]! * s - 0.5 * BONE.g * s * s,
                        L.p[2]! + L.v[2]! * s
                    );
                die.position.lerp(
                    g.setY(Math.max(S * 0.6, g.y)).applyQuaternion(pending.turn),
                    1 - Math.exp(-dt * 26)
                );
                die.quaternion.premultiply(new Quaternion().setFromAxisAngle(pending.axis, dt * 20));
                if (t - pending.at > 2.5) {
                    pending = null;
                    if (ctx.me()) goTo(ctx, ctx.me()!);
                }
            } else if (play) {
                play.advance(dt);
                play.pose(die.position, die.quaternion);
                die.quaternion.multiply(label);
                if (melt > 0) {
                    melt = Math.max(0, melt - (dt * speed) / 0.17);
                    const k = melt * melt * (3 - 2 * melt);
                    die.position.addScaledVector(offP, k);
                    die.quaternion.multiply(new Quaternion().slerp(offQ, k));
                }
            } else if (h) {
                const v = h.at.clone().sub(die.position);
                h.vel.multiplyScalar(Math.exp(-dt * 26)).addScaledVector(v, dt * 900);
                die.position.addScaledVector(h.vel, dt);
                // It rolls in the palm: turned by the way the hand moves, and rattling when shaken.
                const w = V().crossVectors(UP, h.vel).multiplyScalar(0.55);
                w.add(
                    V(Math.sin(t * 43), Math.sin(t * 37 + 2) * 0.7, Math.cos(t * 47)).multiplyScalar(
                        h.shake * 30
                    )
                );
                const a = w.length() * dt;
                if (a > 1e-5)
                    die.quaternion.premultiply(new Quaternion().setFromAxisAngle(w.normalize(), a));
                if (h.shake > 0.3 && Math.random() < dt * 22 * h.shake)
                    strike(STRIKES.rattle, 0.1 + h.shake * 0.22, die.position.x / 6);
            } else if (hop) {
                hop.t = Math.min(1, hop.t + (dt * 1000) / hop.ms);
                const k = hop.t;
                die.position.lerpVectors(hop.from, hop.to, k);
                die.position.y = mix(hop.from.y, hop.to.y, k) + 4 * k * (1 - k) * hop.h;
                die.quaternion.slerpQuaternions(hop.q0, hop.q1, smooth(0.05, 0.92, k));
                if (k >= 1) {
                    strike(STRIKES.slate, 0.16, die.position.x / 6);
                    dust.ring(hop.to.clone().setY(0.02), 4, 1, 0.14, 0.4, CHALK[0]!, 0.12);
                    hop = null;
                }
            } else if (mayThrow(ctx, ctx.me()) === "roll" && !calm) {
                // My turn: it fidgets on the slate, asking for it.
                const k = Math.max(0, Math.sin(t * 2.4) - 0.93) / 0.07;
                die.position.y = S / 2 + k * 0.05;
            }
            vel.copy(die.position)
                .sub(last)
                .divideScalar(Math.max(1e-3, dt * speed));
            last.copy(die.position);
            shade.update(die);
            dust.update(dt * speed);
            pawns.update(dt);
            help(busy);
        }
    };
}
