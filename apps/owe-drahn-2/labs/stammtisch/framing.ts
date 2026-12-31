import { Vector3 } from "three";
import type { Act } from "../../src/stage/act.ts";
import type { Shot } from "../../src/stage/rig.ts";
import { TABLE } from "../../src/stage/stage.ts";
import { STACK, tagged } from "../../src/hud/play/desk.ts";
import { ARC, degrees } from "../../src/hud/play/seats.ts";

/**
 * One still camera. The controls take part of the screen, so the lens is shifted: the table sits in the middle of what
 * is left, and every shot other acts ask for does too.
 *
 * On a phone held upright nobody sits at the sides. The others share the far half of the table, in the same order, so
 * the table itself can be as wide as the screen. That works up to eight people. From nine on they sit all around.
 */
export function framing(
    /** What the controls leave over, in px from the left and from the top. */
    free: () => { left: number; right: number; floor: number }
): Act {
    let was = "";
    const upright = matchMedia(STACK);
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
                const short = innerWidth < 600 && free().floor / innerWidth < 1.35,
                    angle = Math.PI * 1.5 + (degrees(i, n, short) * Math.PI) / 180,
                    inward = new Vector3(-Math.cos(angle), 0, -Math.sin(angle)),
                    // Around the whole table everyone moves in a little, so the ring still fits the width.
                    far = TABLE.seatRadius * (n > ARC ? 0.9 : 1);
                return { angle, inward, pos: inward.clone().multiplyScalar(-far) };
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
                w = Math.max(200, Math.min(cw, f.right) - f.left),
                phone = upright.matches,
                all = ctx.view().players,
                n = all.length,
                names = tagged(n, phone ? "stack" : "desk"),
                // Long names need two lines, and on a short phone the count takes half of the place for them.
                deep = names && f.floor / cw < 1.35 && all.filter(p => p.name.length > 9).length > 1,
                // Held upright, the count and the names stand above the furthest pictures.
                head = phone ? (n > ARC ? 64 : deep ? 142 : names ? 104 : 96) : 0,
                h = Math.min(ch, Math.max(180, f.floor)) - head,
                // How far the camera looks down is up to the place, within limits.
                view = (ctx.shared.view ?? {}) as { phone?: number; desk?: number },
                key = [
                    cw,
                    ch,
                    w,
                    h,
                    f.left,
                    names,
                    deep,
                    n > 2,
                    phone && n <= ARC,
                    view.phone,
                    view.desk
                ].join();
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
                halfW = arc
                    ? names && n > 2
                        ? 6
                        : n > 6
                          ? 5.75
                          : 5.35
                    : n > 2
                      ? tall
                          ? 6.35
                          : n > 6
                            ? 8.4
                            : 7.6
                      : 6,
                halfH = 6.3 * Math.sin(elev) + (names ? (tall ? 2.1 : 1.75) : 1.2),
                /** px above the middle of the table for something at this height and this far towards us. */
                see = (dist: number, y: number, z: number) =>
                    ((((y - 0.4) * Math.cos(elev) - z * Math.sin(elev)) /
                        ((dist - (y - 0.4) * Math.sin(elev) - z * Math.cos(elev)) * t)) *
                        ch) /
                    2,
                // From the top of the furthest picture, standing up, to the foot of my own.
                up = (dist: number) => see(dist, 1.2, -5.95),
                need = (dist: number) => up(dist) - see(dist, -0.75, 6.3),
                wide = halfW / (t * a * (w / cw)),
                dist = phone ? nearest(need, h, wide) : Math.max(wide, halfH / (t * (h / ch))),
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
            const mid = phone ? head + up(dist) + Math.max(0, h - need(dist)) * 0.62 : ch / 2;
            camera.setViewOffset(
                cw,
                ch,
                (cw - w) / 2 - f.left,
                phone ? ch / 2 - mid : (ch - h) / 2,
                cw,
                ch
            );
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

/** The nearest distance from which it is not taller than `max`, but at least `from`. */
function nearest(tall: (dist: number) => number, max: number, from: number) {
    let far = from;
    while (tall(far) > max && far < 200) far *= 1.02;
    return far;
}
