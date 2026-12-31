import { Vector3 } from "three";
import type { Act } from "../../src/stage/act.ts";
import type { Shot } from "../../src/stage/rig.ts";
import { TABLE } from "../../src/stage/stage.ts";
import { UPRIGHT } from "../drumherum/shared.tsx";

/** The most people that fit on the far side of the table on a phone, you included. */
export const ARC = 8;

/**
 * One still camera. The controls take part of the screen, so the lens is shifted: the table sits in the middle of what
 * is left, and every shot other acts ask for does too.
 *
 * On a phone held upright nobody sits at the sides. The others share the far half of the table, in the same order, so
 * the table itself can be as wide as the screen. That works up to eight people. From nine on they sit all around.
 */
export function framing(
    free: () => { /** px from the left */ right: number; /** px from the top */ floor: number }
): Act {
    let was = "";
    const upright = matchMedia(UPRIGHT);
    return {
        name: "framing",
        init(ctx) {
            const round = ctx.seat;
            ctx.seat = id => {
                const ps = ctx.view().players,
                    n = ps.length,
                    at = (x: string | null) =>
                        Math.max(
                            0,
                            ps.findIndex(p => p.id === x)
                        ),
                    i = (at(id) - at(ctx.me()) + n) % Math.max(1, n);
                if (!upright.matches) return round(id);
                if (n > ARC) {
                    // Everyone moves in a little, so the full ring still fits the width.
                    const s = round(id);
                    s.pos.multiplyScalar(0.9);
                    return s;
                }
                if (!i) return round(id);
                const others = n - 1,
                    half = Math.min(64, 27 * (others - 1)),
                    deg = others > 1 ? -half + (2 * half * (i - 1)) / (others - 1) : 0,
                    angle = Math.PI * 1.5 + (deg * Math.PI) / 180,
                    inward = new Vector3(-Math.cos(angle), 0, -Math.sin(angle));
                return { angle, inward, pos: inward.clone().multiplyScalar(-TABLE.seatRadius) };
            };
        },
        update(_dt, _t, ctx) {
            // While the camera leans in on a risky roll, the name tags would slide over the count and the cup.
            document
                .querySelector(".st")
                ?.classList.toggle("close", ctx.rig.pos.distanceTo(ctx.rig.home.pos) > 1.2);
            const { camera, el } = ctx.stage,
                cw = el.clientWidth,
                ch = el.clientHeight,
                f = free(),
                w = Math.min(cw, Math.max(200, f.right)),
                phone = upright.matches,
                // The count stands above the table on a phone, not beside it.
                top = phone ? Math.min(84, f.floor * 0.13) : 0,
                h = Math.min(ch, Math.max(180, f.floor)) - top,
                n = ctx.view().players.length,
                // How far the camera looks down is up to the place, within limits.
                view = (ctx.shared.view ?? {}) as { phone?: number; desk?: number },
                key = [cw, ch, w, h, n > 2, phone && n <= ARC, view.phone, view.desk].join();
            if (key === was) return;
            const tall = w / h < 1.05,
                arc = phone && n <= ARC,
                within = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)),
                down = within(view.phone ?? 54, 44, 56),
                elev =
                    ((arc
                        ? down
                        : tall
                          ? down + (h / w > 1.15 ? 8 : 0)
                          : within(view.desk ?? 41, 34, 44)) *
                        Math.PI) /
                    180,
                fov = 34,
                t = Math.tan((fov * Math.PI) / 360),
                a = cw / ch,
                // Room for seats at the sides, and for mats and name tags at the far end.
                halfW = arc ? 5.35 : n > 2 ? (tall ? 6.35 : 7.25) : 6,
                halfH = 6.3 * Math.sin(elev) + (tall ? 2.1 : 1.75),
                dist = Math.max(halfW / (t * a * (w / cw)), halfH / (t * (h / ch))),
                pull = Math.max(1, 1.18 / Math.max(0.42, a)) ** 0.82,
                look = new Vector3(0, 0.4, tall ? 0 : 0.1),
                s: Shot = {
                    look,
                    pos: new Vector3(0, Math.sin(elev), Math.cos(elev))
                        .multiplyScalar(dist / pull)
                        .add(look),
                    fov
                };
            // A tall phone has room to spare. Most of it goes above the table, where the place can be seen.
            const spare = phone ? Math.max(0, h - (halfH * ch) / (dist * t)) : 0;
            camera.setViewOffset(cw, ch, (cw - w) / 2, (ch - h) / 2 - top - spare * 0.3, cw, ch);
            if (was) void ctx.rig.setHome(s, 350);
            else {
                ctx.rig.home = s;
                ctx.rig.snap(s);
            }
            // The place's fog starts behind the table, wherever the camera had to go.
            ctx.shared.distance = dist;
            was = key;
        }
    };
}
