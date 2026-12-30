import { BufferAttribute, CylinderGeometry, Group, Mesh, Vector3 } from "three";
import { ease } from "../../src/stage/clock.ts";
import { C } from "./actor.ts";
import type { Take } from "./cast.ts";
import { ball, Block, box, limb, Puppet, woodMaterial } from "./kit.ts";
import { RING, stapel, type Stapel } from "./stapel.ts";

export const kegelclub = (): Take<Stapel> => {
    const mallet = new Group(),
        orb = new Group();
    let rope: Mesh;
    const p = new Vector3(),
        q = new Vector3(),
        up = new Vector3(0, 1, 0),
        hook = new Vector3(0, 13, 0);
    const string = () => {
        // The ball hangs on a cord, as on a pub table.
        p.subVectors(orb.position, hook);
        const l = p.length();
        rope.position.addVectors(orb.position, hook).multiplyScalar(0.5);
        rope.quaternion.setFromUnitVectors(up, p.normalize());
        rope.scale.set(1, l, 1);
    };
    return {
        name: "kegelclub",
        make: look => stapel(look),
        headY: 2.2,
        maxTurn: 1.0,
        chin: 0.3,
        radius: 4.3,
        squeeze: 0.94,
        size: 1,
        mine: { r: 6.2, y: -1.15, deadY: 0.95, signX: 1.75, signY: 1.2 },
        font: '"Titan One", "Arial Rounded MT Bold", sans-serif',
        weight: 400,
        sign: { board: "#f6ead0", edge: "#2a1a12", ink: "#2a1a12", dim: "#b7a27c", pip: "#c9341d" },
        init({ ctx }) {
            const wood = woodMaterial({ bare: "#d8ab6a", worn: 0.8 });
            const solid = (b: Block) => {
                const u = new Puppet();
                u.hang(b.carve({ cell: 0.08, chisel: 0.012 }), u.root);
                return u.build(wood);
            };
            mallet.add(
                solid(
                    new Block(0.5)
                        .glue(limb([-0.42, 0, 0], [0.42, 0, 0], 0.32), "#a8723a", 0.02)
                        .glue(limb([0, 0.2, 0], [0, 2.3, 0], 0.085, 0.1), "#d8ab6a", 0.02)
                        .paint(box(-0.3, 0, 0, 0.06, 1, 1), "#c9341d", 0.02)
                        .paint(box(0.3, 0, 0, 0.06, 1, 1), "#c9341d", 0.02)
                )
            );
            orb.add(
                solid(
                    new Block(0.25)
                        .glue(ball(0, 0, 0, 0.72), "#3a2015")
                        .paint(box(0, 0, 0, 1, 0.07, 1), "#e2b23a", 0.02)
                        .glue(limb([0, 0.68, 0], [0, 0.84, 0], 0.09), "#e2b23a", 0.02)
                )
            );
            rope = new Mesh(new CylinderGeometry(0.03, 0.03, 1, 6), wood);
            const n = rope.geometry.attributes.position!.count;
            rope.geometry.setAttribute("color", rope.geometry.attributes.normal!.clone());
            rope.geometry.setAttribute("surf", orbSurf(n));
            for (let i = 0; i < n; i++) rope.geometry.attributes.color!.setXYZ(i, 0.75, 0.6, 0.36);
            for (const o of [mallet, orb, rope]) {
                o.visible = false;
                o.frustumCulled = false;
                ctx.stage.scene.add(o);
            }
        },
        dead(m, on) {
            m.b.down = on ? 1 : 0;
            m.b.downYaw = m.a.mine ? -m.ry : 0;
            m.b.loose = false;
            m.b.dizzy = 0;
            if (on) m.b.lives(0);
            m.a.headY = on ? 0.6 : 0.7 + m.a.lives * RING;
        },
        /** A mallet knocks the lowest ring out from under it. Everybody above comes down a floor. */
        async owed(cast, m, lives) {
            const { ctx } = cast,
                { clock } = ctx,
                { b, a } = m,
                g = a.group,
                ring = b.rings[5 - lives]!;
            b.lives(lives + 1);
            const s = m.size,
                side = a.look % 2 ? 1 : -1;
            // Swings along the rim, seen from the camera, never across the die.
            const right = q.set(side, 0, 0).clone();
            a.feel("brace", null, clock.t, 0, 0.62);
            mallet.visible = true;
            mallet.scale.setScalar(s);
            const foot = g.position.clone();
            const set = (ang: number, off: number) => {
                const L = 2.3 * s;
                // The handle's end stays put, the head comes down in an arc.
                mallet.position.set(
                    foot.x + right.x * (off + Math.sin(ang) * L),
                    foot.y + RING * 0.5 * s + (1 - Math.cos(ang)) * L,
                    foot.z
                );
                mallet.rotation.z = -side * -ang;
            };
            await clock.tween(330, k => set(0.75 + 0.55 * k, 1.35 * s), ease.out);
            await clock.tween(170, k => set(1.3 * (1 - k), 1.35 * s), ease.in);
            // Tock.
            cast.shake(0.28);
            a.kick(C.squash, 3);
            a.kick(C.lean, side * 2.5);
            const from = ring.getWorldPosition(new Vector3()),
                to = new Vector3(0, 0.12, 0),
                world = new Vector3(),
                rs = ring.scale.x;
            b.drop();
            a.headY = 0.7 + lives * RING;
            a.feel("shock", to, clock.t, 0.04, 0.55);
            void clock
                .tween(300, k => set(-0.35 * k, 1.35 * s), ease.out)
                .then(() =>
                    clock.tween(260, k => {
                        set(-0.35 + 1.5 * k, 1.35 * s + k * 1.5);
                        mallet.scale.setScalar(s * (1 - k));
                        if (k >= 1) mallet.visible = false;
                    })
                );
            // The ring skids to the middle, runs round the count on its edge and falls over.
            await clock.tween(
                1050,
                k => {
                    const slide = Math.min(1, k / 0.45),
                        e = 1 - (1 - slide) ** 2,
                        w = Math.max(0, (k - 0.35) / 0.65),
                        turn = w * 9,
                        r = 1.05 * Math.sin(Math.min(1, w * 1.6) * Math.PI * 0.5) * Math.min(1, w * 3);
                    world.lerpVectors(from, to, e);
                    world.x += Math.sin(turn) * r;
                    world.z += Math.cos(turn) * r;
                    const tilt = Math.sin(Math.min(1, k * 2.2) * Math.PI * 0.5) * (1 - w) * 1.25;
                    world.y = from.y * (1 - e) + 0.14 + Math.sin(tilt) * 0.62;
                    g.worldToLocal(world);
                    ring.position.copy(world);
                    ring.rotation.set(tilt, turn - g.rotation.y, 0, "YXZ");
                    ring.scale.setScalar(rs * (k > 0.86 ? Math.max(0.0001, (1 - k) / 0.14) : 1));
                },
                ease.linear
            );
            ring.scale.setScalar(0.0001);
            a.feel(lives <= 2 ? "sad" : "relief", null, clock.t, 0, 1.2);
            await clock.wait(180);
        },
        /** Strike. */
        async died(cast, m, lost) {
            const { ctx } = cast,
                { clock } = ctx,
                { b, a } = m,
                g = a.group,
                s = m.size;
            const out = g.position.clone().setY(0).normalize(),
                floor = g.position.y;
            const hit = g.position.clone().setY(floor + (0.45 + lost * RING * 0.5) * s);
            const start = out.clone().multiplyScalar(-7).setY(8.5),
                mid = out
                    .clone()
                    .multiplyScalar(-1.2)
                    .setY(1.4 + lost * 0.12);
            orb.visible = rope.visible = true;
            orb.scale.setScalar(1);
            a.feel("shock", start, clock.t, 0, 1);
            await clock.tween(
                620,
                k => {
                    const u = 1 - k;
                    orb.position
                        .copy(start)
                        .multiplyScalar(u * u)
                        .addScaledVector(mid, 2 * u * k)
                        .addScaledVector(hit, k * k);
                    string();
                },
                k => k * k * (0.55 + 0.45 * k)
            );
            cast.shake(0.6);
            b.loose = true;
            // My own head lands where I can see it, looking at me.
            if (a.mine) {
                b.downYaw = -m.ry;
                m.y = 0.95;
            }
            b.dizzy = 1;
            a.calm();
            // The ball swings on and back out of sight.
            const away = hit.clone().addScaledVector(out, 7).setY(9);
            void clock
                .tween(
                    700,
                    k => {
                        orb.position.lerpVectors(hit, away, k);
                        orb.position.y = hit.y + (away.y - hit.y) * k * k;
                        string();
                    },
                    ease.out
                )
                .then(() => (orb.visible = rope.visible = false));
            // Everything else flies.
            const local = out.clone().applyAxisAngle(up, -g.rotation.y);
            const n = b.count;
            for (let i = 6 - n; i < 6; i++) {
                const r = b.rings[i]!,
                    p0 = r.position.clone(),
                    k0 = i * 2.4 + a.look,
                    vx = local.x * (2 + (i % 3)) + Math.sin(k0) * 2.6,
                    vz = local.z * (2 + (i % 3)) + Math.cos(k0) * 2.6,
                    vy = 5 + ((i * 3) % 4) * 1.3,
                    sx = Math.sin(k0 * 3) * 9,
                    sz = Math.cos(k0 * 5) * 9;
                void clock.tween(
                    1500,
                    k => {
                        const t = k * 1.5;
                        r.position.set(p0.x + vx * t, p0.y + vy * t - 9 * t * t, p0.z + vz * t);
                        r.rotation.set(sx * t, 0, sz * t);
                        r.scale.setScalar(k > 0.8 ? Math.max(0.0001, (1 - k) * 5) : 1);
                    },
                    ease.linear
                );
            }
            b.count = 0;
            const h = b.head,
                p1 = h.position.clone(),
                r1 = h.rotation.clone();
            // Up, over, and down on its ear.
            await clock.tween(
                640,
                k => {
                    h.position.set(
                        p1.x + (0.6 - p1.x) * k,
                        p1.y + (0.62 - p1.y) * k + Math.sin(k * Math.PI) * 2.2,
                        p1.z + (0.1 - p1.z) * k
                    );
                    h.rotation.set(
                        r1.x + (-0.22 - r1.x) * k,
                        r1.y + (0.25 + b.downYaw - r1.y) * k,
                        r1.z + (1.28 - Math.PI * 2 - r1.z) * k,
                        "YXZ"
                    );
                    h.scale.setScalar(1);
                },
                ease.linear
            );
            cast.shake(0.25);
            await clock.tween(
                620,
                k => {
                    const o = Math.abs(Math.sin(k * Math.PI * 2.5)) * (1 - k);
                    h.position.y = 0.62 + o * 0.7;
                    h.rotation.z = 1.28 + Math.sin(k * 11) * (1 - k) * 0.7;
                },
                ease.linear
            );
            b.lives(0);
            b.loose = false;
            b.down = 1;
            a.headY = 0.6;
            void clock.wait(1300).then(() => {
                b.dizzy = 0;
                if (a.lives <= 0) a.feel("angry", ctx.stage.camera.position, clock.t);
            });
            await clock.wait(150);
        }
    };
};

const orbSurf = (n: number) =>
    new BufferAttribute(
        Float32Array.from({ length: n * 4 }, (_, i) => [0.8, 1, 0, 0][i % 4]!),
        4
    );
