/** Take c, "Trumm": you flick a die into the sky. What comes back down is the size of a house, and it may be for you. */
import {
    CanvasTexture,
    CircleGeometry,
    Color,
    Fog,
    Group,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    Quaternion,
    RingGeometry,
    SRGBColorSpace,
    Vector3,
    type Object3D
} from "three";
import { bustChance } from "../../src/game/engine.ts";
import type { Act, Ctx } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import { STRIKES, strike } from "../../src/stage/audio.ts";
import { flat } from "./flat.ts";
import { calm, framing, Hand, hint, Pawns, Playback, restSpot, seatTurn, V } from "./kit.ts";
import {
    bake,
    canvas,
    clamp,
    contactShadow,
    dieGeometry,
    dieMaterial,
    Dust,
    ENAMEL_PAINT,
    fbm,
    light,
    Marks,
    mix,
    smooth,
    UP
} from "./look.ts";
import { mulberry, planTrumm, TRUMM, trummBeats, trummRate, type Hit, type Roll } from "./sim.ts";

const BIG = TRUMM.size,
    /** In the hand it is an ordinary die. */ SMALL = 0.95,
    PLASTER = [new Color("#e6dcc6"), new Color("#cbbfa6"), new Color("#a59a84")],
    RUBBLE = [...PLASTER, new Color("#8a7f6c"), new Color("#9c1f16")],
    SUN = 4;

export const squareWorld = (): Act => ({
    name: "dice-square",
    init(ctx) {
        const { scene, quality } = ctx.stage,
            n = quality === "high" ? 1024 : 512;
        scene.background = new Color("#86a9b5");
        scene.fog = new Fog("#86a9b5", 26, 70);
        light(ctx.stage, {
            ambient: "#7fa0b4",
            env: 0.62,
            boxes: [
                { pos: [-6, 7, -6], size: 3.4, color: "#fff1d6", power: 5 },
                { pos: [8, 5, 3], size: 2.6, color: "#cfe4ea", power: 1.8 },
                { pos: [0, -9, 0], size: 6, color: "#d8c8a6", power: 0.9 }
            ],
            key: [-6, 11, -4.5],
            color: "#ffe9c4",
            power: SUN
        });
        // A lime-washed village square with a playing circle painted on it.
        const cloud = fbm(n, n, 5, 5, 5, 51),
            grit = fbm(n, n, 170, 170, 2, 52),
            crack = fbm(n, n, 9, 9, 4, 53);
        const ground = bake(n, n, i => {
            const hair = 1 - smooth(0, 0.012, Math.abs(crack[i]! - 0.5)),
                v =
                    0.86 +
                    (cloud[i]! - 0.5) * 0.34 +
                    (grit[i]! - 0.5) * 0.16 -
                    hair * smooth(0.56, 0.7, cloud[i]!) * 0.25;
            return [232 * v, 224 * v, 206 * v, 130 + grit[i]! * 80 + cloud[i]! * 40 - hair * 60];
        });
        ground.map.repeat.set(9, 9);
        ground.bump.repeat.set(9, 9);
        const floor = new Mesh(
            new CircleGeometry(90, 64).rotateX(-Math.PI / 2),
            new MeshStandardMaterial({
                map: ground.map,
                bumpMap: ground.bump,
                bumpScale: 1.6,
                roughness: 0.93
            })
        );
        floor.receiveShadow = true;
        scene.add(floor);
        const worn = fbm(512, 512, 14, 14, 4, 54),
            [c, g] = canvas(512, 512),
            im = g.createImageData(512, 512);
        for (let i = 0; i < 512 * 512; i++)
            im.data.set([255, 255, 255, 255 * smooth(0.3, 0.46, worn[i]!)], i * 4);
        g.putImageData(im, 0, 0);
        const alpha = new CanvasTexture(c),
            paint = (r0: number, r1: number, color: string, y: number) => {
                const m = new Mesh(
                    new RingGeometry(r0, r1, 96).rotateX(-Math.PI / 2),
                    new MeshStandardMaterial({
                        map: alpha,
                        color,
                        transparent: true,
                        roughness: 0.8,
                        depthWrite: false
                    })
                );
                m.position.y = y;
                m.receiveShadow = true;
                scene.add(m);
            };
        paint(4.78, 5.02, "#2c5a52", 0.002);
        paint(4.52, 4.6, "#2c5a52", 0.002);
        paint(0, 0.34, "#2c5a52", 0.002);
    }
});

function craterTexture() {
    const N = 512,
        [c, g] = canvas(N, N),
        r = mulberry(21);
    g.lineCap = "round";
    const run = (x: number, y: number, a: number, l: number, w: number) => {
        while (l > 0 && w > 0.5) {
            const s = 8 + r() * 16,
                nx = x + Math.cos(a) * s,
                ny = y + Math.sin(a) * s;
            g.strokeStyle = "rgba(60,50,38,.9)";
            g.lineWidth = w;
            g.beginPath();
            g.moveTo(x, y);
            g.lineTo(nx, ny);
            g.stroke();
            g.strokeStyle = "rgba(255,248,230,.5)";
            g.lineWidth = w * 0.5;
            g.beginPath();
            g.moveTo(x + 2, y + 2);
            g.lineTo(nx + 2, ny + 2);
            g.stroke();
            if (r() < 0.24) run(nx, ny, a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.7), l * 0.4, w * 0.6);
            a += (r() - 0.5) * 0.7;
            [x, y, l] = [nx, ny, l - s];
            w *= 0.96;
        }
    };
    // They start at the edges of a square: the shape that hit.
    for (let i = 0; i < 22; i++) {
        const a = (i / 22) * 6.283 + r() * 0.2,
            m = 118 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
        run(N / 2 + Math.cos(a) * m, N / 2 + Math.sin(a) * m, a, 40 + r() ** 2 * 130, 5);
    }
    g.fillStyle = "rgba(72,58,40,.28)";
    g.fillRect(N / 2 - 120, N / 2 - 120, 240, 240);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
}
function gloomTexture() {
    const [c, g] = canvas(256, 256);
    g.filter = "blur(14px)";
    g.fillStyle = "#000";
    g.fillRect(58, 58, 140, 140);
    return new CanvasTexture(c);
}

export function trummDice(): Act {
    const joy = { value: 0 },
        die = new Group();
    let hand: Hand,
        pawns: Pawns,
        dust: Dust,
        craters: Marks,
        shade: ReturnType<typeof contactShadow>,
        gloom: Mesh<PlaneGeometry, MeshBasicMaterial>,
        help: (hide: boolean) => void,
        frame: () => void,
        play: Playback | null = null,
        label = new Quaternion(),
        size = SMALL,
        run = 0,
        busy = false,
        hop: {
            from: Vector3;
            to: Vector3;
            q0: Quaternion;
            q1: Quaternion;
            s0: number;
            t: number;
            ms: number;
        } | null = null,
        launched: { v: Vector3; at: number } | null = null;
    /** Who has been flattened. They stay that way until the next round. */
    const pancakes = new Map<string, number>();
    const spotOf = (ctx: Ctx, id: string) =>
        ctx
            .seat(id)
            .inward.clone()
            .multiplyScalar(-3.9)
            .setY(SMALL / 2);
    const knock = (ctx: Ctx, h: Hit, at: Vector3, first: boolean, mine: boolean) => {
        const p = clamp((h.j - 2) / 34);
        strike(STRIKES.pot, 0.12 + p * 0.9, at.x / 7);
        if (first || p > 0.5) strike(STRIKES.crack, 0.3 + p * 0.6, at.x / 7);
        const g = at.clone().setY(0.1);
        dust.ring(
            g,
            Math.round(6 + p * 34),
            5 + p * 10,
            0.6 + p * 0.35,
            0.9,
            PLASTER[0]!,
            0.16 + p * 0.2,
            first ? BIG * 0.6 : 0.5
        );
        dust.chips(g, Math.round(p * 30), 5 + p * 7, 0.16, RUBBLE);
        pawns.jolt(at, 1.5 + p * 7.5);
        if (!calm) {
            ctx.rig.punch(V(0, -(0.1 + p * 0.75), 0));
            ctx.rig.shake(0.08 + p * 0.5);
        }
        if (mine) navigator.vibrate?.(Math.round(10 + p * 50));
    };
    async function roll(id: string, e: Roll, ctx: Ctx) {
        busy = true;
        const my = ++run,
            r = bustChance(e.before),
            plan = planTrumm(e, r),
            turn = seatTurn(ctx, id),
            beats = trummBeats(r),
            goal = restSpot(plan, turn),
            mine = id === ctx.me(),
            dead = () => my !== run;
        hand.cancel();
        hop = null;
        const v0 = launched;
        launched = null;
        label.fromArray(plan.label);
        // Up. It is small in the hand and grows on its way, so what leaves the picture is already a threat.
        const p0 = die.position.clone(),
            s0 = size,
            top = V(p0.x * 0.35 + Math.sin(e.throw.angle) * 1.5, 15.5, 1.2).applyQuaternion(
                new Quaternion()
            ),
            axis = V(-1, e.throw.spin, 0).applyQuaternion(turn).normalize();
        strike(STRIKES.whoosh, 1, p0.x / 6);
        dust.ring(p0.clone().setY(0.05), 10, 4, 0.35, 0.5, PLASTER[0]!, 0.25);
        if (!calm && r > 0) {
            const h = ctx.rig.home;
            // Everybody looks up.
            void ctx.rig.to(
                {
                    pos: h.pos.clone().add(V(0, -1.2 * r, 1.2)),
                    look: h.look.clone().add(V(0, 1.1 + r, -1)),
                    fov: 44
                },
                beats.up + beats.sky * 0.5
            );
        }
        const spinQ = new Quaternion();
        await ctx.clock.tween(
            v0 ? beats.up * 0.85 : beats.up,
            k => {
                if (dead()) return;
                die.position.lerpVectors(p0, top, k);
                size = mix(s0, BIG, smooth(0.1, 1, k));
                die.quaternion.premultiply(spinQ.setFromAxisAngle(axis, 0.28));
            },
            x => 1 - (1 - x) ** 2
        );
        if (dead()) return;
        die.visible = false;
        // Nothing but a shadow, and it is in no hurry to say who it is for.
        const start = V().fromArray(plan.path.rows).applyQuaternion(turn).setY(0),
            seats = ctx.view().players.filter(p => p.lives > 0),
            prey = seats.map(p => ctx.seat(p.id).pos.clone().multiplyScalar(0.8));
        const thrower = ctx.seat(id).pos.clone().multiplyScalar(0.72);
        gloom.visible = true;
        await ctx.clock.tween(
            beats.sky,
            k => {
                if (dead()) return;
                const a = V();
                if (r > 0 && prey.length) {
                    // Wanders past the others, lingers on the one who threw, then makes up its mind.
                    const f = k * 2.4 + e.seed * 0.001,
                        i = Math.floor(f) % prey.length;
                    a.copy(prey[i]!).lerp(prey[(i + 1) % prey.length]!, smooth(0, 1, f % 1));
                    a.lerp(thrower, smooth(0.35, 0.7, k)).lerp(start, smooth(0.72, 1, k));
                } else a.copy(start);
                gloom.position.set(a.x, 0.012, a.z);
                gloom.scale.setScalar(BIG * mix(2.9, 2.1, k));
                gloom.material.opacity = 0.2 + 0.6 * k;
            },
            ease.linear
        );
        if (dead()) return;
        die.visible = true;
        size = BIG;
        if (r > 0 && !calm) {
            const h = ctx.rig.home,
                shot = e.bust
                    ? // Room for the whole thing to come at us, whoever it is for.
                      {
                          pos: h.pos.clone().add(V(goal.x * 0.4, 1.6, goal.z * 0.45)),
                          look: V().lerp(goal, 0.7).setY(0.8),
                          fov: 45
                      }
                    : {
                          pos: h.pos.clone().lerp(goal.clone().add(V(0, 8.6, 7.4)), 0.5 + r * 0.4),
                          look: goal.clone().setY(1),
                          fov: 42
                      };
            // The same slow move either way until it tips, or the camera would tell.
            void ctx.rig.to(
                {
                    pos: h.pos.clone().add(V(0, 0.8, 1.2)),
                    look: V(0, 0.8, 0.8).applyQuaternion(turn).setY(0.8),
                    fov: 43
                },
                140,
                ease.out
            );
            tipShot = { at: plan.path.tip - 0.01, go: () => void ctx.rig.to(shot, 420, ease.out) };
        } else tipShot = null;
        let n = 0;
        const rate = trummRate(plan, e.bust);
        play = new Playback(
            plan.path,
            t => {
                if (tipShot && t > tipShot.at) {
                    tipShot.go();
                    tipShot = null;
                }
                // It has already been falling for a while: skip the empty part of the sky.
                return rate(t);
            },
            turn,
            (h, at) => {
                if (n === 0) {
                    gloom.visible = false;
                    craters.add(
                        at.x * 0.4 + start.x * 0.6,
                        at.z * 0.4 + start.z * 0.6,
                        Math.random() * 6,
                        BIG * 2,
                        BIG * 2
                    );
                }
                knock(ctx, h, at, n++ === 0, mine);
                // The slab that comes down on somebody.
                if (e.bust && h.t > plan.path.tip) squash(ctx, id, goal);
            }
        );
        const now = play;
        await now.finished;
        if (dead()) return;
        play = null;
        if (e.bust) squash(ctx, id, goal);
        die.position.copy(goal);
        die.quaternion.copy(flat(die.quaternion));
    }
    let tipShot: { at: number; go: () => void } | null = null;
    function squash(ctx: Ctx, id: string, at: Vector3) {
        if (pancakes.has(id)) return;
        pancakes.set(id, ctx.clock.t);
        craters.add(at.x, at.z, Math.PI / 2 - ctx.seat(id).angle, BIG * 2.15, BIG * 2.15);
        strike(STRIKES.crack, 1, at.x / 7);
        strike(STRIKES.pot, 1, at.x / 7);
        const p = at.clone().setY(0.1);
        dust.ring(p, 60, 15, 0.8, 1.2, PLASTER[0]!, 0.3, BIG * 0.6);
        dust.chips(p.addScaledVector(ctx.seat(id).inward, BIG * 0.5), 46, 11, 0.2, RUBBLE);
        if (!calm) {
            ctx.rig.punch(V(0, -1.2, 0));
            ctx.rig.shake(0.7);
        }
        pawns.jolt(at, 9);
    }
    async function settled(e: Roll, ctx: Ctx) {
        const my = run,
            r = bustChance(e.before);
        if (e.die === 3) await free(ctx);
        else await ctx.clock.wait(e.bust ? 460 : 230 + r * 240);
        if (my === run && r > 0) void ctx.rig.release(620);
    }
    /** A 3 weighs nothing: the whole house bobs up like a balloon, turns once and comes down on tiptoe. */
    async function free(ctx: Ctx) {
        const my = run,
            p0 = die.position.clone(),
            q0 = die.quaternion.clone();
        strike(STRIKES.chime, 1);
        await ctx.clock.tween(
            520,
            k => {
                if (my !== run) return;
                const u = Math.sin(Math.PI * k);
                die.position.y = p0.y + u * 1.7;
                die.quaternion
                    .copy(q0)
                    .premultiply(new Quaternion().setFromAxisAngle(UP, (Math.PI / 2) * smooth(0, 1, k)))
                    .premultiply(
                        new Quaternion().setFromAxisAngle(
                            V(0, 0, 1),
                            Math.sin(k * Math.PI * 2) * 0.09 * u
                        )
                    );
                stretch = 1 + Math.sin(k * Math.PI * 2) * 0.09;
                joy.value = u * 0.55;
            },
            ease.linear
        );
        if (my !== run) return;
        stretch = 1;
        joy.value = 0;
        strike(STRIKES.chime, 0.4);
        dust.ring(p0.clone().setY(0.06), 18, 5, 0.5, 0.7, new Color("#6fb596"), 0.3, BIG * 0.55);
        pawns.jolt(p0, 1.6);
        await ctx.clock.wait(90);
    }
    let stretch = 1;
    /** It shrinks back to something you can hold on its way to the next hand. */
    function goTo(ctx: Ctx, id: string, ms = 400) {
        busy = false;
        const to = spotOf(ctx, id),
            d = die.position.distanceTo(to);
        hop = {
            from: die.position.clone(),
            to,
            q0: die.quaternion.clone(),
            // The last number stays on top on the way.
            q1: flat(die.quaternion, d > 0.6 ? Math.PI / 2 : 0),
            s0: size,
            t: 0,
            ms: d < 0.6 && size < 1 ? 160 : ms
        };
        if (size > 1) strike(STRIKES.whoosh, 0.5);
    }
    return {
        name: "dice-trumm",
        init(ctx) {
            const high = ctx.stage.quality === "high",
                body = new Mesh(
                    dieGeometry(1, high ? 64 : 36, { round: 0.055, pip: 0.088, deep: 0.3 }),
                    dieMaterial(1, ENAMEL_PAINT, { joy }, 0.6)
                );
            body.castShadow = body.receiveShadow = true;
            die.add(body);
            die.position.set(0, SMALL / 2, 0);
            shade = contactShadow(BIG, 0.85, "#2a1d0c");
            gloom = new Mesh(
                new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
                new MeshBasicMaterial({
                    map: gloomTexture(),
                    transparent: true,
                    depthWrite: false,
                    color: "#1c1a22"
                })
            );
            gloom.visible = false;
            gloom.renderOrder = 2;
            dust = new Dust(high ? 640 : 260, ctx.stage, 34);
            craters = new Marks(high ? 7 : 5, craterTexture(), 0.75, 0.004);
            pawns = new Pawns(ctx);
            ctx.stage.scene.add(die, shade.mesh, gloom, dust.points, craters.mesh);
            ctx.shared.die = die;
            hand = new Hand(ctx, {
                target: () => die.position,
                y: 1.3,
                rest: 3.9,
                grab: () => {
                    hop = null;
                    strike(STRIKES.rattle, 0.15);
                },
                drop: h => goTo(ctx, h.id, 200),
                release(t, h, toy) {
                    launched = { v: V(Math.sin(t.angle), 0, -Math.cos(t.angle)), at: ctx.clock.t };
                    if (toy)
                        void roll(h.id, toy, ctx)
                            .then(() => settled(toy, ctx))
                            .then(() => goTo(ctx, h.id));
                },
                toy: (id, r) =>
                    void roll(id, r, ctx)
                        .then(() => settled(r, ctx))
                        .then(() => goTo(ctx, id))
            });
            frame = framing(ctx);
            frame();
            help = hint(ctx, "Grab it. Hurl it at the sky.", hand, () =>
                die.position.clone().add(V(0, -0.3, 0.9))
            );
        },
        sync(view, ctx) {
            run++;
            busy = false;
            play?.stop();
            play = hop = launched = tipShot = null;
            hand.cancel();
            gloom.visible = false;
            die.visible = true;
            size = SMALL;
            stretch = 1;
            joy.value = 0;
            pancakes.clear();
            for (const p of view.players) if (p.lives <= 0) pancakes.set(p.id, -9);
            die.position.copy(view.turn ? spotOf(ctx, view.turn) : V(0, SMALL / 2, 0));
            die.quaternion.copy(flat(die.quaternion));
        },
        on: {
            rolled: (e, ctx) => roll(e.id, e, ctx),
            settled: (e, ctx) => settled(e, ctx),
            started() {
                pancakes.clear();
                craters.clear();
            },
            reset() {
                pancakes.clear();
                busy = false;
            },
            turn: (e, ctx) => goTo(ctx, e.id)
        },
        signal: (from, kind, data) => hand.signal(from, kind, data),
        update(dt, t, ctx) {
            frame();
            hand.locked = busy;
            hand.update(dt, t);
            const h = hand.hold;
            if (play) {
                play.advance(dt);
                play.pose(die.position, die.quaternion);
                die.quaternion.multiply(label);
            } else if (launched) {
                // Already leaving my hand while the server makes up its mind.
                die.position.addScaledVector(launched.v, dt * 5).add(V(0, dt * 16, 0));
                if (t - launched.at > 1.5 && ctx.me()) {
                    launched = null;
                    goTo(ctx, ctx.me()!);
                }
            } else if (h) {
                h.vel
                    .multiplyScalar(Math.exp(-dt * 24))
                    .addScaledVector(h.at.clone().sub(die.position), dt * 820);
                die.position.addScaledVector(h.vel, dt);
                const w = V().crossVectors(UP, h.vel).multiplyScalar(0.5);
                w.add(
                    V(Math.sin(t * 43), 0.6 * Math.sin(t * 37), Math.cos(t * 47)).multiplyScalar(
                        h.shake * 26
                    )
                );
                const a = w.length() * dt;
                if (a > 1e-5)
                    die.quaternion.premultiply(new Quaternion().setFromAxisAngle(w.normalize(), a));
                // Something heavy wants out: it swells a little when shaken.
                size += (SMALL * (1 + h.shake * 0.35) - size) * Math.min(1, dt * 10);
                if (h.shake > 0.3 && Math.random() < dt * 14 * h.shake)
                    strike(STRIKES.pot, 0.04 + h.shake * 0.08);
            } else if (hop) {
                hop.t = Math.min(1, hop.t + (dt * 1000) / hop.ms);
                const k = hop.t;
                size = mix(hop.s0, SMALL, smooth(0, 0.75, k));
                die.position.lerpVectors(hop.from, hop.to, smooth(0, 1, k));
                die.position.y = mix(hop.from.y, hop.to.y, k) + 4 * k * (1 - k) * 1.3;
                die.quaternion.slerpQuaternions(hop.q0, hop.q1, smooth(0.05, 0.9, k));
                if (k >= 1) {
                    strike(STRIKES.pot, 0.07, hop.to.x / 7);
                    dust.ring(hop.to.clone().setY(0.03), 5, 1.5, 0.22, 0.4, PLASTER[0]!, 0.2);
                    hop = null;
                }
            }
            die.scale.set(size / Math.sqrt(stretch), size * stretch, size / Math.sqrt(stretch));
            shade.mesh.visible = die.visible && die.position.y < BIG * 1.4;
            shade.size(size);
            shade.update(die);
            dust.update(dt);
            // The square is flat, so everyone stands on it and not half in it.
            pawns.lift = 0.8;
            pawns.update(dt);
            for (const [id, since] of pancakes) {
                const m: Object3D | undefined = pawns.at(id);
                if (!m) continue;
                const k = clamp((t - since) / 0.06),
                    wob = Math.exp(-(t - since) * 5) * Math.sin((t - since) * 34) * 0.1;
                m.rotation.set(0, 0, 0);
                m.scale.set(mix(1, 1.75, k) + wob, mix(1, 0.09, k), mix(1, 1.75, k) + wob);
                m.position.y = 0.09;
            }
            pawns.unflat(id => pancakes.has(id));
            help(busy);
        }
    };
}
