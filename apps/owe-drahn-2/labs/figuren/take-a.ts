import { Vector3 } from "three";
import { ease } from "../../src/stage/clock.ts";
import { C } from "./actor.ts";
import type { Take } from "./cast.ts";
import { woodMaterial } from "./kit.ts";
import { percht, type Percht } from "./percht.ts";

/** Where an empty mask comes to lie, in the space of its wearer. */
const LIE = { x: 0.72, y: 0.16, z: 1.12, rx: -0.5, ry: 0.5, rz: -0.55, s: 0.7 };

export const perchten = (): Take<Percht> => {
    const mat = woodMaterial();
    const a = new Vector3(),
        b = new Vector3();
    return {
        name: "perchten",
        make: look => percht(look, mat),
        headY: 1.6,
        radius: 5.75,
        squeeze: 0.74,
        size: 0.92,
        font: '"Grenze Gotisch", Georgia, serif',
        weight: 800,
        sign: { board: "#3b2415", edge: "#150b05", ink: "#f3e2bd", dim: "#7d6345", pip: "#ffb52e" },
        dead(m, on) {
            m.b.bare = on ? 1 : 0;
            m.b.maskLoose = on;
            if (on) {
                m.b.head.position.set(LIE.x, LIE.y, LIE.z);
                m.b.head.rotation.set(LIE.rx, LIE.ry, LIE.rz);
                m.b.head.scale.setScalar(LIE.s);
                m.b.lives(0);
            }
        },
        /** Grabs one of its own six, twists it off and throws it on the count. */
        async owed(cast, m, lives) {
            const { ctx } = cast,
                { clock } = ctx,
                { b: body, a: actor } = m,
                piece = body.crown[lives]!;
            piece.getWorldPosition(actor.grab);
            actor.group.worldToLocal(actor.grab);
            actor.grab.y -= 0.05;
            actor.grab.z += 0.2;
            actor.feel("tug", null, clock.t, 0, 0.72);
            void clock.tween(200, k => (actor.grip = k), ease.out);
            await clock.wait(610);
            // Snap.
            const side = Math.sign(actor.grab.x) || 1;
            actor.kick(C.squash, 6);
            actor.kick(C.roll, side * 9);
            actor.kick(C.lean, side * -2);
            body.root.attach(piece);
            a.copy(piece.position);
            b.set(0, 0.45, 0);
            actor.group.worldToLocal(b);
            const r0 = piece.rotation.z,
                x0 = piece.rotation.x,
                s0 = piece.scale.x;
            actor.feel("shock", b, clock.t, 0.12, 0.75);
            void clock.tween(260, k => (actor.grip = 1 - k), ease.linear, 80);
            await clock.tween(
                600,
                k => {
                    piece.position.lerpVectors(a, b, k);
                    piece.position.y += Math.sin(k * Math.PI) * 1.9;
                    piece.rotation.z = r0 - side * k * 11;
                    piece.rotation.x = x0 + k * 4;
                    piece.scale.setScalar(s0 * (1 + 0.7 * Math.sin(k * Math.PI)));
                },
                ease.linear
            );
            cast.shake(0.22);
            // It hits the count and is used up.
            await clock.tween(
                420,
                k => {
                    piece.position.y = b.y + Math.sin(k * Math.PI) * 0.9;
                    piece.rotation.z = r0 - side * (11 + k * 8);
                    piece.scale.setScalar(s0 * Math.max(0.0001, 1 - k * k));
                },
                ease.linear
            );
            body.lives(lives);
            actor.feel(lives <= 2 ? "sad" : "relief", null, clock.t, 0, 1.3);
            await clock.wait(200);
        },
        /** The mask topples onto the table. Oh. It was only little Sepp. */
        async died(cast, m, lost) {
            const { ctx } = cast,
                { clock } = ctx,
                { b: body, a: actor } = m,
                h = body.head;
            actor.feel("shock", ctx.stage.camera.position, clock.t, 0, 2);
            await clock.tween(420, k => (h.rotation.z += Math.sin(k * 26) * 0.09), ease.linear);
            body.maskLoose = true;
            const p0 = h.position.clone(),
                q = h.rotation.clone();
            await clock.tween(
                430,
                k => {
                    h.position.set(
                        p0.x + (0.2 - p0.x) * k,
                        p0.y + 0.4 * Math.sin(k * Math.PI) - 0.12 * k,
                        p0.z + (LIE.z - p0.z) * k
                    );
                    h.rotation.set(q.x + (0.95 - q.x) * k, q.y * (1 - k), q.z * (1 - k));
                    h.scale.setScalar(1 - (1 - LIE.s) * k);
                },
                ease.in
            );
            cast.shake(0.35);
            // Clonk. Whatever was still growing on it goes everywhere.
            for (let i = 0; i < lost; i++) {
                const c = body.crown[i]!,
                    out = (i - 2.5) * 0.75;
                body.root.attach(c);
                const x = c.position.x,
                    y = c.position.y,
                    z = c.position.z,
                    s = c.scale.x,
                    r = c.rotation.z,
                    up = 1.3 + ((i * 7) % 4) * 0.35;
                void clock.tween(
                    800 + ((i * 5) % 3) * 90,
                    k => {
                        c.position.set(
                            x + out * k * 1.3,
                            Math.max(0.1, y + (0.1 - y) * k * k + up * Math.sin(k * Math.PI)),
                            z + 0.9 * k
                        );
                        c.rotation.z = r + out * 5 * k;
                        c.scale.setScalar(s * Math.max(0.0001, k < 0.75 ? 1 : (1 - k) * 4));
                    },
                    ease.linear
                );
            }
            // And the mask rolls onto its back, empty.
            body.bare = 0.5;
            actor.calm();
            void clock.tween(
                560,
                k => {
                    h.position.set(
                        0.2 + (LIE.x - 0.2) * k,
                        LIE.y + 0.08 * (1 - k) + Math.abs(Math.sin(k * Math.PI * 2)) * 0.34 * (1 - k),
                        LIE.z
                    );
                    h.rotation.set(0.95 + (LIE.rx - 0.95) * k, LIE.ry * k, LIE.rz * k);
                },
                ease.out
            );
            actor.feel("sad", ctx.stage.camera.position, clock.t, 0.25, 2.2);
            await clock.tween(480, k => (body.bare = 0.5 + 0.5 * k), ease.back);
            await clock.wait(650);
            body.lives(0);
        }
    };
};
