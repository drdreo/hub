import { Fog, Vector3 } from "three";
import type { Act } from "../../src/stage/act.ts";
import type { Shot } from "../../src/stage/rig.ts";
import { TABLE } from "../../src/stage/stage.ts";
import { UPRIGHT } from "../drumherum/shared.tsx";

/**
 * One still camera. The controls take part of the screen, so the lens is shifted: the table sits in the middle of what
 * is left, and every shot other acts ask for does too.
 *
 * On a phone held upright nobody sits at the sides. The others share the far half of the table, in the same order, so
 * the table itself can be as wide as the screen.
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
                const others = n - 1;
                if (!i) return round(id);
                if (!upright.matches) {
                    // A crowd stands in two rows.
                    const s = round(id);
                    if (n > 16 && i % 2) s.pos.multiplyScalar(1.24);
                    return s;
                }
                const rows = Math.ceil(others / 8),
                    cols = Math.ceil(others / rows),
                    k = i - 1,
                    r = TABLE.seatRadius + (k % rows) * 1.05,
                    half =
                        rows > 1 ? (Math.asin(5 / r) * 180) / Math.PI : Math.min(64, 27 * (cols - 1)),
                    deg = cols > 1 ? -half + (2 * half * Math.floor(k / rows)) / (cols - 1) : 0,
                    angle = Math.PI * 1.5 + (deg * Math.PI) / 180,
                    inward = new Vector3(-Math.cos(angle), 0, -Math.sin(angle));
                return { angle, inward, pos: inward.clone().multiplyScalar(-r) };
            };
        },
        update(_dt, _t, ctx) {
            const { camera, el } = ctx.stage,
                cw = el.clientWidth,
                ch = el.clientHeight,
                f = free(),
                n = ctx.view().players.length,
                w = Math.min(cw, Math.max(200, f.right)),
                phone = upright.matches,
                // The count stands above the table on a phone, not beside it.
                top = phone ? Math.min(84, f.floor * 0.13) + (n > 16 ? f.floor * 0.05 : 0) : 0,
                h = Math.min(ch, Math.max(180, f.floor)) - top,
                key = [cw, ch, w, h, n > 2, n > 16, phone].join();
            if (key === was) return;
            const tall = w / h < 1.05,
                elev = ((phone ? 54 : tall ? 50 : 41) * Math.PI) / 180,
                fov = 34,
                t = Math.tan((fov * Math.PI) / 360),
                a = cw / ch,
                // Room for seats at the sides, and for mats and name tags at the far end.
                halfW = phone ? 5.35 : n > 16 ? 8.6 : n > 2 ? 7.25 : 6,
                halfH = (!phone && n > 16 ? 7.6 : 6.3) * Math.sin(elev) + (tall ? 2.1 : 1.75),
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
            camera.setViewOffset(cw, ch, (cw - w) / 2, (ch - h) / 2 - top, cw, ch);
            if (was) void ctx.rig.setHome(s, 350);
            else {
                ctx.rig.home = s;
                ctx.rig.snap(s);
            }
            // The room's fog starts behind the table, wherever the camera had to go.
            const fog = ctx.stage.scene.fog;
            if (fog instanceof Fog) {
                fog.near = dist + 3;
                fog.far = dist + 27;
            }
            was = key;
        }
    };
}
