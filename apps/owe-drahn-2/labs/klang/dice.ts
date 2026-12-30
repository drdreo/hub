/** The plain die, thrown as a chain of hops whose touchdowns are known in advance: the sound is booked for exactly then. */
import { Quaternion, Vector3, type Mesh } from "three";
import { baseDice, faceUp } from "../../src/acts/base/index.ts";
import type { Act } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import { TABLE } from "../../src/stage/stage.ts";
import type { Klang } from "./api.ts";
import { strikes } from "./moments.ts";

export function klangDice(k: Klang): Act {
    const base = baseDice(),
        half = TABLE.dieSize / 2,
        rest = new Vector3(0, half, 0.9);
    return {
        name: "klang-dice",
        async init(ctx) {
            await base.init?.(ctx);
            (ctx.shared.die as Mesh).position.copy(rest);
        },
        on: {
            async rolled(e, ctx) {
                const die = ctx.shared.die as Mesh,
                    plan = k.plan(e),
                    w = k.who(e.id),
                    end = plan.at(-1)!,
                    // Slow motion or fast-forward: then the picture leads. Otherwise the sound clock does.
                    exact = k.awake && ctx.clock.scale === 1 && ctx.clock.rate === 1,
                    from = ctx.seat(e.id).pos.clone().multiplyScalar(0.8).setY(1.5),
                    q1 = faceUp(e.die),
                    axis = new Vector3(from.z, e.throw.spin * 2, -from.x).normalize(),
                    turn = new Quaternion(),
                    at = [0, ...plan],
                    spin = at.map((_, i) => (i === plan.length ? 0 : 13 * 0.42 ** i)),
                    far = at.map((_, i) => 1 - (1 - i / plan.length) ** 1.7),
                    t0 = k.desk.now();
                if (exact) strikes(k.take, w, plan, e.throw.power, t0);
                let hop = 0;
                await ctx.clock.tween(
                    end * 1000,
                    x => {
                        const t = exact
                            ? Math.min(end, Math.max(0, x === 1 ? end : k.desk.heard() - t0))
                            : x * end;
                        while (hop < plan.length - 1 && t >= at[hop + 1]!) {
                            hop++;
                            if (!exact)
                                strikes(k.take, w, [k.desk.now()], e.throw.power * 0.6 ** (hop - 1), 0);
                        }
                        const a = at[hop]!,
                            b = at[hop + 1]!,
                            u = Math.min(1, (t - a) / (b - a)),
                            f = far[hop]! + (far[hop + 1]! - far[hop]!) * u;
                        die.position.lerpVectors(from, rest, f);
                        die.position.y =
                            half +
                            (hop ? 0 : (from.y - half) * (1 - u)) +
                            22 * (b - a) ** 2 * u * (1 - u) * 1.6;
                        const s = spin[hop]! + (spin[hop + 1]! - spin[hop]!) * u;
                        die.quaternion.copy(q1).premultiply(turn.setFromAxisAngle(axis, s));
                    },
                    ease.linear
                );
                if (!exact) strikes(k.take, w, [k.desk.now()], e.throw.power * 0.3, 0);
                die.position.copy(rest);
                die.quaternion.copy(q1);
            }
        }
    };
}
