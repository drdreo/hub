import { Quaternion, Vector3, type Mesh, type Object3D } from "three";
import { baseDice, faceUp } from "../../src/acts/base/index.ts";
import type { Act } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import { TABLE } from "../../src/stage/stage.ts";
import { Spring } from "./pawns.ts";
import type { Show } from "./show.ts";
import { sound } from "./sound.ts";

/**
 * The plain die, but it lives on whatever turns. `carrier` has +X towards the player who's up, so the die is always
 * in front of them and rides along. It gets thrown at the middle and bounces back to where it was.
 */
export const carriedDie = (
    show: Show,
    carrier: () => Object3D,
    o: { rest: number; post: number }
): Act => {
    const base = baseDice(),
        half = TABLE.dieSize / 2,
        slip = new Spring(0, 0, 15, 0.45),
        at = new Vector3(o.rest, half, 0);
    let die: Mesh | undefined,
        flying = false,
        before = 0;
    return {
        name: "carried-die",
        async init(ctx) {
            await base.init!(ctx);
            const d: Mesh = (die = ctx.shared.die);
            d.position.copy(at);
            carrier().add(d);
        },
        sync() {
            flying = false;
            slip.set(0);
            before = show.turner.speed;
        },
        on: {
            async rolled(e, { clock }) {
                if (!die) return;
                const d = die;
                await show.face(e.id);
                flying = true;
                const rnd = (k: number) => ((e.seed / 2 ** (k * 7)) % 1) * 2 - 1,
                    from = at.clone().setY(half + 0.1),
                    hand = new Vector3(5, 1.7, 0),
                    post = new Vector3(o.post, 1, e.throw.angle * 0.5),
                    to = new Vector3(o.rest + rnd(1) * 0.12, half, rnd(2) * 0.3),
                    q0 = d.quaternion.clone(),
                    q1 = new Quaternion()
                        .setFromAxisAngle(new Vector3(0, 1, 0), e.throw.spin * 0.7)
                        .multiply(faceUp(e.die)),
                    axis = new Vector3(0.25, e.throw.spin * 0.5, 1).normalize(),
                    spin = new Quaternion();
                await clock.tween(130, k => d.position.lerpVectors(from, hand, k), ease.out);
                let hit = false;
                await clock.tween(
                    820,
                    k => {
                        if (k < 0.3) {
                            const u = k / 0.3;
                            d.position.lerpVectors(hand, post, u).y += Math.sin(u * Math.PI) * 0.7;
                        } else {
                            if (!hit) {
                                hit = true;
                                sound.tick(1);
                            }
                            const u = (k - 0.3) / 0.7,
                                s = 1 - (1 - u) ** 2;
                            d.position.lerpVectors(post, to, s);
                            const y =
                                u < 0.45
                                    ? 1 + 1.5 * u - ((1 - half + 1.5 * 0.45) / 0.45 ** 2) * u * u
                                    : half +
                                      Math.abs(Math.sin(((u - 0.45) / 0.55) * Math.PI * 2)) *
                                          0.55 *
                                          (1 - u) ** 1.3;
                            d.position.y = Math.max(half, y);
                        }
                        d.quaternion
                            .slerpQuaternions(q0, q1, Math.min(1, k * 1.5))
                            .premultiply(spin.setFromAxisAngle(axis, (1 - k) ** 1.7 * 17));
                    },
                    ease.linear
                );
                sound.tick(0.6);
                at.copy(to);
                flying = false;
            }
        },
        update(dt) {
            if (!die) return;
            // It doesn't quite want to come along.
            const T = show.turner,
                a = dt > 0 ? (T.speed - before) / dt : 0;
            before = T.speed;
            slip.to = Math.max(-0.16, Math.min(0.16, -a * 0.0011));
            slip.update(dt);
            if (flying) return;
            const c = Math.cos(slip.x),
                s = Math.sin(slip.x);
            die.position.set(at.x * c - at.z * s, half, at.x * s + at.z * c);
        }
    };
};
