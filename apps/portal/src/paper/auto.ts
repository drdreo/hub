/** A game without a scene of its own gets one from its colour, its kind and its name. */
import type { Game, Kind } from "../games";
import { cutWords } from "./letters";
import { curve, dice, mix, pathOf, place, poly, type Contour } from "./shape";
import { at, beat, box, cut, die, shade, wall, type Ctx, type Moment, type World } from "./world";

const pixels = (rows: string[], s: number): Contour => {
    // Outline of a mirrored pixel figure, row by row: right side down, left side up.
    const half = rows.map(r => r.length * s);
    const top = (-rows.length * s) / 2;
    const right = half.flatMap((w, i) => [w, top + i * s, w, top + (i + 1) * s]);
    const left: number[] = [];
    for (let i = right.length - 2; i >= 0; i -= 2) left.push(-right[i]!, right[i + 1]!);
    return [...right, ...left];
};
const HOLES: Record<Kind, Contour[][]> = {
    Dice: [
        [poly("-0.86 -0.86 .24,0.86 -0.86 .24,0.86 0.86 .24,-0.86 0.86 .24")],
        [poly("0 -1.08 .12,0.96 -0.54 .12,0.96 0.54 .12,0 1.08 .12,-0.96 0.54 .12,-0.96 -0.54 .12")]
    ],
    Story: [
        [
            poly(
                "-0.98 -0.74 .3,0.98 -0.74 .3,0.98 0.52 .3,0.05 0.52,-0.5 1.02,-0.42 0.52,-0.98 0.52 .3"
            )
        ],
        [
            curve([
                0, -0.62, -0.36, -0.82, -1, -0.76, -1, -0.76, -1, 0.66, -1, 0.66, -0.36, 0.6, 0, 0.82,
                0, 0.82, 0.36, 0.6, 1, 0.66, 1, 0.66, 1, -0.76, 1, -0.76, 0.36, -0.82, 0, -0.62
            ])
        ]
    ],
    Slot: [
        [box(-1, -0.82, 0.56, 1.64), box(-0.28, -0.96, 0.56, 1.92), box(0.44, -0.82, 0.56, 1.64)],
        [poly("-0.9 -0.92,0.9 -0.92,0.9 -0.5,0.16 0.98,-0.46 0.98,0.26 -0.4,-0.9 -0.4")]
    ],
    Cards: [
        [
            curve(
                [
                    0, -1.02, 0, -1.02, 0.34, -0.56, 0.84, -0.12, 0.88, 0.32, 0.56, 0.56, 0.16, 0.44,
                    0.16, 0.44, 0.3, 0.98, 0.3, 0.98, -0.3, 0.98, -0.3, 0.98, -0.16, 0.44, -0.16, 0.44,
                    -0.56, 0.56, -0.88, 0.32, -0.84, -0.12, -0.34, -0.56
                ],
                true,
                7
            )
        ],
        [poly("0 -1.12,0.78 0,0 1.12,-0.78 0")]
    ],
    Board: [
        [
            poly(
                "-0.7 1,-0.7 0.7 .08,-0.44 0.5,-0.24 -0.1,-0.5 -0.16 .05,-0.5 -0.34 .05,-0.3 -0.38,-0.44 -0.66 .2,-0.3 -1.06 .28,0.3 -1.06 .28,0.44 -0.66 .2,0.3 -0.38,0.5 -0.34 .05,0.5 -0.16 .05,0.24 -0.1,0.44 0.5,0.7 0.7 .08,0.7 1"
            )
        ],
        [
            poly(
                "-0.72 -0.98,-0.36 -0.98,-0.36 -0.74,-0.18 -0.74,-0.18 -0.98,0.18 -0.98,0.18 -0.74,0.36 -0.74,0.36 -0.98,0.72 -0.98,0.72 -0.42,0.48 -0.3,0.48 0.46,0.78 0.64,0.78 1,-0.78 1,-0.78 0.64,-0.48 0.46,-0.48 -0.3,-0.72 -0.42"
            )
        ]
    ],
    Arcade: [
        [pixels(["xx", "xxx", "xxxx", "xxxxx", "xxxxx", "xxx", "xxxx", "xx"], 0.2)],
        [
            poly(
                "-0.34 -1,0.34 -1,0.34 -0.34,1 -0.34,1 0.34,0.34 0.34,0.34 1,-0.34 1,-0.34 0.34,-1 0.34,-1 -0.34,-0.34 -0.34"
            )
        ]
    ]
};

/** The roomiest point of a shape, there the camera flies through. */
function heart(c: Contour): [number, number, number] {
    let best: [number, number, number] = [0, 0, 0];
    for (let x = -0.9; x <= 0.9; x += 0.06)
        for (let y = -0.9; y <= 0.9; y += 0.06) {
            let odd = false;
            let room = 9;
            for (let i = 0, j = c.length - 2; i < c.length; j = i, i += 2) {
                const [ax, ay, bx, by] = [c[i]!, c[i + 1]!, c[j]!, c[j + 1]!];
                if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
                const l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
                const k = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2));
                room = Math.min(room, Math.hypot(ax + (bx - ax) * k - x, ay + (by - ay) * k - y));
            }
            // A little in favour of the middle.
            if (odd && room - Math.hypot(x, y) * 0.12 > best[2] - Math.hypot(best[0], best[1]) * 0.12)
                best = [x, y, room];
        }
    return best;
}

export function autoWorld(game: Game, index: number): World {
    const random = dice(index + 11);
    const base = game.landing;
    const [deep, soft, pale, bright] = [
        shade(base, -0.45),
        shade(base, 0.28),
        shade(base, 0.82),
        shade(base, 0.55)
    ];
    const shape = HOLES[game.kind][Math.floor(index / 6) % 2]!;
    const turn = game.kind === "Dice" || game.kind === "Arcade" ? 0 : (random() - 0.5) * 0.24;
    const hole = shape.map(c => place(c, 0, 0, 1, turn));
    const sign = cutWords(/\d+$/.exec(game.name)?.[0] ?? game.name.slice(0, 1));
    const through = hole.length > 1 ? hole[1]! : hole[0]!;
    const [hx, hy, room] = heart(through);
    // The number stands where the hole has most room and is never wider than it. On the way in it grows.
    const size = Math.min((room * 0.92) / (sign.w / 2), (room * 1.12) / Math.hypot(sign.w / 2, 50));
    const big = (ctx: Ctx, colour: string, lift: number, grown: number) =>
        at(ctx, (-sign.w * grown) / 2, -50 * grown, grown, 0, () =>
            cut(ctx, sign.path, colour, lift / grown, "evenodd")
        );
    const rays = pathOf(
        ...Array.from({ length: 9 }, (_, i) => {
            const a = (i / 9) * Math.PI * 2;
            return [
                0,
                0,
                Math.cos(a) * 5,
                Math.sin(a) * 5,
                Math.cos(a + 0.35) * 5,
                Math.sin(a + 0.35) * 5
            ];
        })
    );
    const steps = Array.from({ length: 4 }, (_, i) =>
        pathOf(
            curve(
                Array.from({ length: 12 }, (_, k) => {
                    const a = (k / 12) * Math.PI * 2;
                    const r = [2.7, 1.95, 1.3, 0.78][i]! * (0.92 + random() * 0.16);
                    return [Math.cos(a) * r, Math.sin(a) * r];
                }).flat()
            )
        )
    );
    const card = pathOf(poly("-0.2 -0.3 .04,0.2 -0.3 .04,0.2 0.3 .04,-0.2 0.3 .04"));
    const pip = pathOf([0, -0.1, 0.075, 0, 0, 0.1, -0.075, 0]);
    const page = pathOf(poly("0 -0.02,0.4 -0.1 .02,0.4 0.24 .02,0 0.32"));
    const pawn = pathOf(place(HOLES.Board[0]![0]!, 0, 0, 0.26));
    const bug = pathOf(place(HOLES.Arcade[0]![0]!, 0, 0, 0.2));
    const tones: [string, string, string] = [pale, bright, soft];
    const things: Record<Kind, (ctx: Ctx, m: Moment) => void> = {
        Dice(ctx, m) {
            for (const side of [-1, 1]) {
                const p = beat(m.t + side, 3.4, 0.4, 0.8);
                die(
                    ctx,
                    side * 0.44,
                    0.56 - Math.sin(p * Math.PI) * 0.4,
                    0.17,
                    0.5 + p * 6.28,
                    0.6 * side,
                    side * 0.2,
                    tones,
                    deep
                );
            }
        },
        Story(ctx, m) {
            at(ctx, 0, 0.5, 1, 0, () => {
                for (const side of [-1, 1]) {
                    ctx.save();
                    ctx.scale(side, 1);
                    cut(ctx, page, pale, 0.03);
                    ctx.restore();
                }
                const p = beat(m.t, 3, 0.4, 1.1);
                if (p > 0 && p < 1) {
                    ctx.save();
                    ctx.transform(Math.cos(p * Math.PI), -Math.sin(p * Math.PI) * 0.3, 0, 1, 0, 0);
                    cut(ctx, page, bright, 0);
                    ctx.restore();
                }
            });
        },
        Slot(ctx, m) {
            for (let i = 0; i < 9; i++) {
                const y = ((i * 0.3 + m.t * 0.35) % 2.7) - 1.35;
                for (const x of [-0.78, 0.78])
                    at(ctx, x, y, 1.1, 0, () => cut(ctx, pip, i % 3 ? bright : pale, 0.02));
            }
        },
        Cards(ctx, m) {
            for (let i = -2; i <= 2; i++)
                at(ctx, i * 0.13, 0.72, 0.9, i * (0.24 + Math.sin(m.t * 1.2) * 0.05), () => {
                    ctx.translate(0, -0.22);
                    cut(ctx, card, i % 2 ? bright : pale, 0.03);
                    at(ctx, -0.08, -0.16, 0.7, 0, () => cut(ctx, pip, deep, 0));
                });
        },
        Board(ctx, m) {
            [-0.46, 0, 0.46].forEach((x, i) => {
                const p = beat(m.t, 3.6, 0.3 + i * 0.9, 0.5);
                at(ctx, x, 0.62 - Math.abs(Math.sin(p * Math.PI)) * 0.22, 1, 0, () =>
                    cut(ctx, pawn, i % 2 ? bright : pale, 0.03)
                );
            });
        },
        Arcade(ctx, m) {
            const step = Math.floor(m.t * 2.5);
            for (let i = 0; i < 3; i++)
                at(ctx, (i - 1) * 0.5 + ((step % 6) - 2.5) * 0.05, 0.6 - (step % 2) * 0.03, 1, 0, () =>
                    cut(ctx, bug, i % 2 ? bright : pale, 0.03)
                );
        }
    };
    // The door has the shape of the hole, drawn round the point where the way leads through.
    const door = through.map((v, i) => v - (i % 2 ? hy : hx));
    const size2 = 0.2 / room;
    return {
        body: hole,
        gate: [hx, hy],
        hole: (_, calm) =>
            calm && shape.length > 1
                ? hole.map((c, i) => place(c, 0, 0, i === 1 ? 1 + calm * 0.6 : 1))
                : hole,
        plies: [soft, deep],
        layers: [
            {
                z: 1,
                draw(ctx, m) {
                    wall(ctx, shade(base, -0.18));
                    if (index % 2) at(ctx, 0, 0, 1, m.t * 0.05, () => cut(ctx, rays, base, 0));
                    else if (!m.small)
                        steps.forEach((p, i) =>
                            cut(ctx, p, [shade(base, -0.06), base, shade(base, 0.1), soft][i]!, 0.04)
                        );
                    else cut(ctx, steps[3]!, soft, 0);
                }
            },
            {
                z: 0.8,
                draw(ctx, m) {
                    const p = m.near;
                    at(
                        ctx,
                        hx,
                        hy + Math.sin(m.t * 1.4 + index) * 0.03 * p,
                        1,
                        Math.sin(m.t * 0.9 + index) * 0.05,
                        () => big(ctx, pale, 0.04, mix(size, Math.max(size, 0.0058), p))
                    );
                }
            },
            {
                z: 0.78,
                draw(ctx, m) {
                    if (m.small) return;
                    ctx.translate(hx * m.near, m.open * 1.6 + hy * m.near);
                    things[game.kind](ctx, m);
                }
            }
        ],
        door: { after: 1, x: hx, y: hy, r: size2, shape: () => door }
    };
}
