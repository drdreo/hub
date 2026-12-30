import { Fog, Vector3 } from "three";
import type { Act } from "../../src/stage/act.ts";
import type { Shot } from "../../src/stage/rig.ts";

/**
 * One still camera. The controls take part of the screen, so the lens is shifted: the table sits in the middle of what
 * is left, and every shot other acts ask for does too.
 */
export function framing(
    free: () => { /** px from the left */ right: number; /** px from the top */ floor: number }
): Act {
    let was = "",
        /** Seats move in on a phone, so the table can fill the width. */ near = 1;
    return {
        name: "framing",
        init(ctx) {
            const seat = ctx.seat;
            ctx.seat = id => {
                const s = seat(id);
                s.pos.multiplyScalar(near);
                return s;
            };
        },
        update(_dt, _t, ctx) {
            const { camera, el } = ctx.stage,
                cw = el.clientWidth,
                ch = el.clientHeight,
                f = free(),
                w = Math.min(cw, Math.max(200, f.right)),
                h = Math.min(ch, Math.max(180, f.floor)),
                n = ctx.view().players.length,
                key = [cw, ch, w, h, n > 2].join();
            if (key === was) return;
            const tall = w / h < 1.05;
            near = tall ? 0.9 : 1;
            const elev = ((tall ? (h / w > 1.15 ? 62 : 54) : 41) * Math.PI) / 180,
                fov = 34,
                t = Math.tan((fov * Math.PI) / 360),
                a = cw / ch,
                // Room for seats at the sides, and for mats and name tags at the far end.
                halfW = n > 2 ? (tall ? 6.35 : 7.25) : 6,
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
            camera.setViewOffset(cw, ch, (cw - w) / 2, (ch - h) / 2, cw, ch);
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
