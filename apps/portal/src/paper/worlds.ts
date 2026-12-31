/** The scenes of the games. Each has its own colours, its own things and its own movement. */
import {
    clamp,
    curve,
    dice,
    ease,
    ellipse,
    mix,
    pathOf,
    place,
    poly,
    trace,
    type Contour
} from "./shape";
import { cutWords } from "./letters";
import { at, beat, box, cut, die, disc, SHOWS, wall, type Ctx, type World } from "./world";

const TAU = Math.PI * 2;

/* ---------------------------------------------------------------- Owe Drahn: a Beisl, late */

const THROW = 2.7;
const ROLLS = [5, 6, 4, 5, 3, 6, 4];
/** Number on the die and how far the throw to it has come. */
const rolled = (t: number) => {
    const k = Math.floor(t / THROW);
    const at = (i: number) => ROLLS[((i % ROLLS.length) + ROLLS.length) % ROLLS.length]!;
    return { from: at(k - 1), to: at(k), k, p: clamp((t - k * THROW) / 0.75) };
};
const SPOTS: Record<number, [number, number, number][]> = {
    1: [
        [0, 0, 0.62],
        [0, 0, 0],
        [0, 0, 0],
        [0.46, 0, 0],
        [0, 0, 0],
        [0, 0, 0]
    ],
    2: [
        [-0.48, -0.48, 0.58],
        [0.48, 0.48, 0.58],
        [0, 0, 0],
        [0.46, 0, 0],
        [0.45, -0.45, 0],
        [-0.45, 0.45, 0]
    ],
    3: [
        [-0.64, -0.64, 0.46],
        [0.64, 0.64, 0.46],
        [0, 0, 0.39],
        [0.46, 0, 0],
        [0.64, -0.64, 0],
        [-0.64, 0.64, 0]
    ],
    4: [
        [-0.55, -0.55, 0.49],
        [0.55, 0.55, 0.49],
        [0, 0, 0],
        [0.46, 0, 0],
        [0.55, -0.55, 0.49],
        [-0.55, 0.55, 0.49]
    ],
    5: [
        [-0.63, -0.63, 0.43],
        [0.63, 0.63, 0.43],
        [0, 0, 0.4],
        [0.46, 0, 0],
        [0.63, -0.63, 0.43],
        [-0.63, 0.63, 0.43]
    ],
    6: [
        [-0.52, -0.73, 0.34],
        [0.52, 0.73, 0.34],
        [-0.52, 0, 0.34],
        [0.52, 0, 0.34],
        [0.52, -0.73, 0.34],
        [-0.52, 0.73, 0.34]
    ]
};
const DIE_R = 0.3;
const DIE_Y = 0.1;

function oweDrahn(): World {
    const boards = pathOf(...Array.from({ length: 15 }, (_, i) => box(-2.1 + i * 0.3, 0.12, 0.27, 3)));
    const rail = pathOf(box(-9, 0.05, 18, 0.07));
    const bottle = (w: number, h: number, neck: number) =>
        poly(
            `${-w} 0,${-w} ${-h * 0.6} ${w},${-neck} ${-h * 0.72} 0.03,${-neck} ${-h},${neck} ${-h},${neck} ${-h * 0.72} 0.03,${w} ${-h * 0.6} ${w},${w} 0`
        );
    const row: [number, Contour, string][] = [
        [-1.32, bottle(0.1, 0.52, 0.035), "#b4552d"],
        [-1.06, bottle(0.12, 0.42, 0.04), "#d9b05a"],
        [-0.8, bottle(0.08, 0.56, 0.03), "#8fae8b"],
        [-0.58, bottle(0.11, 0.46, 0.04), "#c8432c"],
        [-0.34, bottle(0.09, 0.54, 0.03), "#e7d9b0"],
        [0.34, bottle(0.1, 0.5, 0.035), "#d9b05a"],
        [0.58, bottle(0.09, 0.57, 0.03), "#b4552d"],
        [0.81, bottle(0.12, 0.43, 0.045), "#8fae8b"],
        [1.07, bottle(0.08, 0.55, 0.03), "#e7d9b0"],
        [1.3, bottle(0.11, 0.47, 0.04), "#c8432c"]
    ];
    const bottles = row.map(([x, c, colour]) => [pathOf(place(c, x, -0.32)), colour] as const);
    const shelf = pathOf(box(-9, -0.32, 18, 0.05));
    const beam = pathOf([-0.2, 0.1, 0.2, 0.1, 1.15, 2.6, -1.15, 2.6]);
    const shadeOfLamp = pathOf(
        poly("-0.05 -0.1,0.05 -0.1,0.09 0,0.3 0.13 0.1,0.33 0.2,-0.33 0.2,-0.3 0.13 0.1,-0.09 0")
    );
    const bulb = disc(0, 0.2, 0.09, 0.07);
    const table = disc(0, 0.98, 1.75, 0.62);
    const top = disc(0, 0.94, 1.68, 0.56);
    const cloth = disc(0, 0.92, 1.1, 0.36);
    const glass = pathOf(poly("-0.1 -0.24,0.1 -0.24,0.075 0,-0.075 0"));
    const schnapps = pathOf(poly("-0.088 -0.15,0.088 -0.15,0.072 -0.03,-0.072 -0.03"));
    const mug = pathOf(poly("-0.17 -0.42,0.17 -0.42,0.17 0 .03,-0.17 0 .03"));
    const grip = pathOf(
        poly(
            "0.15 -0.34,0.31 -0.34 .08,0.31 -0.08 .08,0.15 -0.08,0.15 -0.14,0.25 -0.14 .04,0.25 -0.28 .04,0.15 -0.28"
        )
    );
    const beer = pathOf(poly("-0.135 -0.34,0.135 -0.34,0.135 -0.04 .02,-0.135 -0.04 .02"));
    const froth = pathOf(
        curve([
            -0.2, -0.36, -0.2, -0.46, -0.1, -0.52, 0.02, -0.48, 0.12, -0.53, 0.2, -0.45, 0.19, -0.35,
            0.08, -0.32, 0.02, -0.26, -0.06, -0.33
        ])
    );
    const swing = (t: number) => Math.sin(t * 1.25) * 0.13;
    // On the wall: the number nobody wants to pass, and somebody's grandfather.
    const plate = disc(-0.56, -1.12, 0.21);
    const ring = disc(-0.56, -1.12, 0.178);
    const face = disc(-0.56, -1.12, 0.155);
    const limit = cutWords("15");
    const frame = pathOf(box(0.4, -1.36, 0.4, 0.48));
    const canvas = pathOf(box(0.445, -1.315, 0.31, 0.39));
    const coat = pathOf(
        curve([0.47, -0.925, 0.49, -1.03, 0.56, -1.07, 0.64, -1.07, 0.71, -1.03, 0.73, -0.925])
    );
    const head = disc(0.6, -1.14, 0.062, 0.075);
    const hat = pathOf(
        poly(
            "0.5 -1.18,0.55 -1.185,0.56 -1.26 .02,0.64 -1.26 .02,0.65 -1.185,0.7 -1.18,0.7 -1.165,0.5 -1.165"
        )
    );
    const beard = pathOf([
        0.54, -1.12, 0.57, -1.105, 0.63, -1.105, 0.66, -1.12, 0.63, -1.02, 0.6, -1.0, 0.57, -1.02
    ]);
    const tones: [string, string, string] = ["#fbf3df", "#e2d2b0", "#b79f78"];
    return {
        body: [poly("-1.05 -1.05 .4,1.05 -1.05 .4,1.05 1.05 .4,-1.05 1.05 .4")],
        gate: [0, 0],
        hole(t, calm) {
            const { from, to, p } = rolled(t);
            const a = SPOTS[from]!;
            const b = SPOTS[to]!;
            const out: Contour[] = [];
            const k = ease(p, 0.25, 1);
            for (let i = 0; i < 6; i++) {
                let [x, y, r] = [0, 1, 2].map(j => mix(a[i]![j]!, b[i]![j]!, k)) as [
                    number,
                    number,
                    number
                ];
                // The paper closes a little while the pips move, so they never touch.
                r *= 1 - Math.sin(k * Math.PI) * 0.24;
                const main = i === (to % 2 ? 2 : 0);
                if (calm) {
                    x *= 1 - calm * (main ? 1 : -0.2);
                    y *= 1 - calm * (main ? 1 : -0.2);
                    r = main ? mix(r, 0.8, ease(calm, 0.3, 1)) : r * (1 - clamp(calm * 2.4));
                }
                if (r > 0.02) out.push(ellipse(x, y, r, r, 64));
            }
            return out;
        },
        plies: ["#c8432c", "#0c241e"],
        layers: [
            {
                z: 0.95,
                draw(ctx, m) {
                    wall(ctx, "#1c5140");
                    if (!m.small) {
                        at(ctx, 0, -1.5, 1, swing(m.t), () => {
                            ctx.translate(0, 0.72);
                            ctx.fillStyle = "#2d7258";
                            ctx.fill(beam);
                        });
                    }
                    if (!m.small) {
                        cut(ctx, plate, "#efe6cf", 0.03);
                        cut(ctx, ring, "#b8321f", 0);
                        cut(ctx, face, "#efe6cf", 0);
                        at(ctx, -0.56 - limit.w * 0.00085, -1.205, 0.0017, 0, () =>
                            limit.print(ctx, "#1b1a17", "")
                        );
                        cut(ctx, frame, "#c9963f", 0.03);
                        cut(ctx, canvas, "#2b4a57", 0);
                        cut(ctx, coat, "#14232b", 0);
                        cut(ctx, head, "#e5b98e", 0);
                        cut(ctx, beard, "#efe6cf", 0);
                        cut(ctx, hat, "#14232b", 0);
                    }
                    cut(ctx, shelf, "#0d2b23", 0.05);
                    for (const [path, colour] of bottles) cut(ctx, path, colour, 0.035);
                    ctx.fillStyle = "#103429";
                    ctx.fillRect(-9, 0.12, 18, 9);
                    ctx.fillStyle = "#17463a";
                    ctx.fill(boards);
                    cut(ctx, rail, "#0d2b23", 0.04);
                }
            },
            {
                z: 0.8,
                draw(ctx, m) {
                    at(ctx, 0, -1.5 - m.open * 0.4, 1, swing(m.t), () => {
                        ctx.fillStyle = "#0a1c17";
                        ctx.fillRect(-0.012, -4, 0.024, 4.7);
                        ctx.translate(0, 0.72);
                        cut(ctx, bulb, "#ffe9a8", 0);
                        cut(ctx, shadeOfLamp, "#e9e2cf", 0.03);
                    });
                }
            },
            {
                z: 0.68,
                draw(ctx, m) {
                    cut(ctx, table, "#4c1710", 0.05);
                    ctx.fillStyle = "#8d2f1f";
                    ctx.fill(top);
                    ctx.fillStyle = "#a63d28";
                    ctx.fill(cloth);
                    const jolt = rolled(m.t).p;
                    const hop = jolt > 0.8 && jolt < 1 ? (1 - jolt) * 0.12 : 0;
                    at(ctx, -0.62, 0.8 - hop, 1.05, 0, () => {
                        cut(ctx, grip, "#dfe9df", 0.03);
                        cut(ctx, mug, "#dfe9df", 0.03);
                        ctx.fillStyle = "#e39a24";
                        ctx.fill(beer);
                        cut(ctx, froth, "#fffaf0", 0.02);
                    });
                    for (const [x, y] of [
                        [0.5, 0.74],
                        [0.74, 0.86]
                    ] as const)
                        at(ctx, x, y - hop, 1.1, 0, () => {
                            cut(ctx, glass, "#dfe9df", 0.03);
                            ctx.fillStyle = "#efc56a";
                            ctx.fill(schnapps);
                        });
                }
            },
            {
                z: 0.55,
                draw(ctx, m) {
                    const { from, to, p, k } = rolled(m.t);
                    const show = ease(m.near, 0.25, 0.8);
                    const q = ease(p);
                    const [ax, ay] = SHOWS[from]!;
                    const [bx, by] = SHOWS[to]!;
                    const spin = k % 2 ? 1 : -1;
                    // Waiting in front of the door the die rocks a little, then it stands still.
                    const rock = show * (1 - ease(m.open, 0, 0.3)) * 0.16;
                    const rx = (mix(ax, bx + TAU, q) + 0.32) * (1 - show) + Math.sin(m.t * 1.7) * rock;
                    const ry =
                        (mix(ay, by + TAU * spin, q) - 0.42) * (1 - show) +
                        Math.cos(m.t * 1.3) * rock * 1.4;
                    const lift = Math.sin(Math.min(1, p * 1.15) * Math.PI) * 0.46 * (1 - show);
                    const y = DIE_Y + 0.33 * (1 - show) - lift;
                    ctx.fillStyle = "rgba(40,8,4,.45)";
                    const s = 1 - lift * 0.8;
                    ctx.fill(disc(0.05, mix(0.75, 0.9, show), 0.4 * s, 0.13 * s));
                    die(
                        ctx,
                        0,
                        y,
                        mix(0.24, DIE_R, show),
                        rx,
                        ry,
                        Math.sin(k * 7) * 0.12 * (1 - show),
                        tones,
                        "#1e1f28"
                    );
                }
            }
        ],
        door: { after: 3, x: 0, y: DIE_Y, r: DIE_R * 0.28, shape: () => ellipse(0, 0, 1, 1, 72) }
    };
}

/* ---------------------------------------------------------------- Tell It: a fire in the forest */

function flame(t: number, sway: number): Contour {
    const p = [
        0, 0.98, 0.42, 0.9, 0.66, 0.58, 0.66, 0.22, 0.53, -0.08, 0.5, -0.3, 0.6, -0.56, 0.34, -0.3,
        0.24, -0.12, 0.22, -0.42, 0.2, -0.7, -0.02, -1.12, -0.06, -0.72, -0.28, -0.42, -0.36, -0.2,
        -0.44, -0.36, -0.5, -0.56, -0.56, -0.24, -0.68, 0.14, -0.68, 0.54, -0.42, 0.9
    ];
    for (let i = 0; i < p.length; i += 2) {
        const up = clamp((0.6 - p[i + 1]!) / 1.7);
        p[i] = p[i]! + Math.sin(t * 2.3 + p[i + 1]! * 3.4) * sway * up;
        p[i + 1] = p[i + 1]! + Math.sin(t * 3.1 + p[i]! * 5) * sway * 0.35 * up;
    }
    return curve(p, true, 5);
}
/** A row of firs, cut from one strip. */
function firs(seed: number, step: number, low: number, high: number, base: number): Path2D {
    const random = dice(seed);
    const path = new Path2D();
    trace(path, box(-3.2, base, 6.4, 4));
    for (let x = -2.6; x < 2.6; x += step * (0.6 + random() * 0.7)) {
        const h = mix(low, high, random()) * (1 + Math.min(1, Math.abs(x)) * 0.35);
        const w = h * (0.2 + random() * 0.05);
        const right: number[] = [];
        const left: number[] = [];
        for (let i = 0; i < 5; i++) {
            const a = i / 5;
            const b = (i + 1) / 5;
            right.push(
                x + w * a * 0.55,
                base - h * (1 - a),
                x + w * b * (0.9 + random() * 0.2),
                base - h * (1 - b) + h * 0.05
            );
            left.unshift(
                x - w * b * (0.9 + random() * 0.2),
                base - h * (1 - b) + h * 0.05,
                x - w * a * 0.55,
                base - h * (1 - a)
            );
        }
        trace(path, [...right, ...left]);
    }
    return path;
}
function tellIt(): World {
    const far = firs(3, 0.2, 0.5, 0.8, 0.2);
    const mid = firs(8, 0.3, 0.75, 1.2, 0.36);
    const random = dice(4);
    const stars = Array.from(
        { length: 26 },
        () => [random() * 3.2 - 1.6, -random() * 1.35 - 0.12, 0.008 + random() * 0.012] as const
    );
    const ground = pathOf(
        curve([-3, 0.42, -1.4, 0.36, -0.4, 0.42, 0.6, 0.37, 1.6, 0.43, 3, 0.38, 3.2, 4, -3.2, 4])
    );
    const logSeat = pathOf(poly("-0.2 -0.045 .03,0.13 -0.045 .03,0.13 0.06 .03,-0.2 0.06 .03"));
    const sit = {
        legs: pathOf(
            curve([
                -0.14, -0.02, -0.08, -0.1, 0.04, -0.12, 0.17, -0.13, 0.215, -0.08, 0.2, 0.02, 0.275,
                0.045, 0.27, 0.08, 0.15, 0.08, 0.125, 0, 0.02, 0, -0.1, 0.03
            ])
        ),
        torso: pathOf(
            curve([
                -0.135, -0.03, -0.16, -0.16, -0.13, -0.285, -0.05, -0.35, 0.04, -0.34, 0.085, -0.27,
                0.075, -0.15, 0.09, -0.05, -0.02, -0.01
            ])
        ),
        lit: pathOf(
            curve([
                0.03, -0.338, 0.085, -0.27, 0.075, -0.15, 0.09, -0.05, 0.045, -0.035, 0.035, -0.15,
                0.045, -0.26
            ])
        ),
        neck: pathOf([-0.02, -0.33, 0.045, -0.33, 0.045, -0.4, -0.01, -0.41]),
        head: pathOf(
            curve([
                -0.045, -0.45, -0.035, -0.505, 0.015, -0.535, 0.066, -0.515, 0.08, -0.47, 0.105, -0.438,
                0.084, -0.425, 0.08, -0.392, 0.055, -0.372, 0.005, -0.378, -0.035, -0.405
            ])
        )
    };
    const hair: Path2D[] = [
        // cap, long hair, bun, curls
        pathOf(
            curve([
                -0.056, -0.445, -0.062, -0.52, -0.01, -0.575, 0.055, -0.565, 0.085, -0.51, 0.082,
                -0.485, 0.02, -0.488, -0.02, -0.46
            ])
        ),
        pathOf(
            curve([
                -0.05, -0.5, 0, -0.56, 0.06, -0.545, 0.08, -0.5, 0.03, -0.492, -0.002, -0.44, -0.012,
                -0.36, -0.05, -0.23, -0.115, -0.2, -0.105, -0.3, -0.072, -0.4
            ])
        ),
        pathOf(
            curve([
                -0.045, -0.41, -0.062, -0.49, -0.015, -0.556, 0.05, -0.548, 0.078, -0.505, 0.02, -0.49,
                -0.012, -0.44, -0.02, -0.4
            ]),
            ellipse(-0.065, -0.555, 0.04, 0.038, 18)
        ),
        pathOf(
            curve([
                -0.03, -0.4, -0.075, -0.42, -0.085, -0.48, -0.07, -0.54, -0.02, -0.585, 0.04, -0.59,
                0.085, -0.555, 0.09, -0.51, 0.05, -0.495, 0.015, -0.48, 0, -0.43
            ])
        )
    ];
    interface Guest {
        x: number;
        y: number;
        s: number;
        colour: string;
        dark: string;
        lit: string;
        skin: string;
        hair: string;
        look: 1 | -1;
        cut: number;
        /** What the hand holds: a stick over the fire, a mug, a sheet of paper. */
        holds: 0 | 1 | 2;
    }
    const people: Guest[] = [
        {
            x: -0.84,
            y: 0.63,
            s: 1.02,
            colour: "#c94f3f",
            dark: "#5e2230",
            lit: "#ff8a5c",
            skin: "#e2a77c",
            hair: "#2a1c28",
            look: 1,
            cut: 1,
            holds: 2
        },
        {
            x: -0.45,
            y: 0.57,
            s: 0.92,
            colour: "#cdbf9f",
            dark: "#4a4450",
            lit: "#fff0c8",
            skin: "#c98b60",
            hair: "#8d2f1f",
            look: 1,
            cut: 0,
            holds: 0
        },
        {
            x: 0.47,
            y: 0.57,
            s: 0.92,
            colour: "#1f9488",
            dark: "#123f4a",
            lit: "#74dcb4",
            skin: "#f0c49a",
            hair: "#b4632a",
            look: -1,
            cut: 2,
            holds: 1
        },
        {
            x: 0.86,
            y: 0.64,
            s: 1.04,
            colour: "#d49a2c",
            dark: "#5b3a22",
            lit: "#ffe07a",
            skin: "#8f5a3c",
            hair: "#1c141c",
            look: -1,
            cut: 3,
            holds: 2
        }
    ];
    const person = (ctx: Ctx, t: number, p: Guest) => {
        const nod = Math.sin(t * 1.1 + p.x * 9) * 0.03;
        cut(ctx, logSeat, "#3a2430", 0.02);
        cut(ctx, sit.legs, p.dark, 0.02);
        ctx.save();
        ctx.rotate(nod);
        cut(ctx, sit.torso, p.colour, 0.025);
        cut(ctx, sit.lit, p.lit, 0);
        cut(ctx, sit.neck, p.skin, 0);
        at(ctx, 0, 0, 1, nod * 0.8, () => {
            cut(ctx, sit.head, p.skin, 0.012);
            cut(ctx, hair[p.cut]!, p.hair, 0);
        });
        const [hx, hy] = [
            [0.19, -0.21],
            [0.15, -0.24],
            [0.17, -0.17]
        ][p.holds]!;
        const wave = Math.sin(t * 1.6 + p.x * 5) * 0.012;
        ctx.lineCap = ctx.lineJoin = "round";
        if (p.holds === 0) {
            ctx.strokeStyle = "#6b4430";
            ctx.lineWidth = 0.013;
            ctx.beginPath();
            ctx.moveTo(hx! - 0.06, hy! + 0.03 + wave);
            ctx.lineTo(hx! + 0.2, hy! - 0.1 + wave * 2);
            ctx.stroke();
            cut(ctx, disc(hx! + 0.2, hy! - 0.1 + wave * 2, 0.026, 0.02), "#fff6e0", 0);
        } else if (p.holds === 1)
            cut(ctx, pathOf(box(hx! - 0.02, hy! - 0.05 + wave, 0.055, 0.065)), "#e2502a", 0);
        else
            cut(
                ctx,
                pathOf([
                    hx! - 0.03,
                    hy! - 0.1 + wave,
                    hx! + 0.09,
                    hy! - 0.12 + wave,
                    hx! + 0.11,
                    hy! + 0.02 + wave,
                    hx! - 0.01,
                    hy! + 0.04 + wave
                ]),
                "#fff6e0",
                0.012
            );
        ctx.strokeStyle = p.dark;
        ctx.lineWidth = 0.064;
        ctx.beginPath();
        ctx.moveTo(-0.045, -0.275);
        ctx.lineTo(0.02, -0.125);
        ctx.lineTo(hx! - 0.025, hy! + wave);
        ctx.stroke();
        ctx.strokeStyle = p.colour;
        ctx.lineWidth = 0.05;
        ctx.stroke();
        ctx.fillStyle = p.skin;
        ctx.fill(disc(hx!, hy! + wave, 0.026));
        ctx.restore();
    };
    const grass = (() => {
        const r = dice(21);
        return pathOf(
            box(-3, 1.02, 6, 3),
            ...Array.from({ length: 70 }, () => {
                const x = r() * 3.6 - 1.8;
                const h = 0.07 + r() * 0.16;
                const b = (r() - 0.5) * 0.12;
                return [x - 0.022, 1.04, x + b, 1.02 - h, x + 0.022, 1.04];
            })
        );
    })();
    const stones = [
        [-0.24, 0.72, 0.05],
        [-0.13, 0.76, 0.045],
        [0.01, 0.775, 0.055],
        [0.14, 0.76, 0.045],
        [0.25, 0.72, 0.05]
    ].map(([x, y, r]) => disc(x!, y!, r!, r! * 0.68));
    const logs = [
        pathOf(place(box(-0.27, -0.035, 0.54, 0.07), 0, 0.68, 1, 0.24)),
        pathOf(place(box(-0.27, -0.035, 0.54, 0.07), 0, 0.68, 1, -0.28))
    ];
    const trunk = (side: number, seed: number) => {
        const r = dice(seed);
        const out: Contour[] = [
            [
                side * 0.98,
                -4,
                side * 1.24,
                -4,
                side * 1.36,
                1.2,
                side * 1.62,
                4,
                side * 0.76,
                4,
                side * 0.95,
                1.2
            ]
        ];
        for (let i = 0; i < 7; i++) {
            const y = -1.5 + i * 0.27;
            const l = 0.26 + r() * 0.3;
            out.push([
                side * 1.1,
                y - 0.06,
                side * (1.05 - l),
                y + 0.16 + r() * 0.1,
                side * (0.98 - l * 0.4),
                y + 0.13,
                side * 1.1,
                y + 0.1
            ]);
        }
        return pathOf(...out.map(c => (side > 0 ? c : reverse(c))));
    };
    const trunks = [trunk(-1, 2), trunk(1, 7)];
    const plane = pathOf([0.2, 0, -0.16, -0.12, -0.09, 0]);
    const wing = pathOf([0.2, 0, -0.09, 0, -0.13, 0.08]);
    const flamePath = (t: number, y: number, s: number, sway: number) =>
        pathOf(place(flame(t, sway), 0, y, s));
    return {
        body: [flame(0, 0)],
        gate: [0, 0.3],
        hole: (t, calm) => [flame(t * 0.55, 0.13 * (1 - calm))],
        plies: ["#e8672c", "#0a1a28"],
        layers: [
            {
                z: 1,
                draw(ctx, m) {
                    wall(ctx, "#12395a");
                    cut(ctx, disc(0.3, -0.66, 0.27), "#f4e3b8", 0);
                    ctx.fillStyle = "#e2cb96";
                    ctx.fill(disc(0.22, -0.72, 0.05));
                    ctx.fill(disc(0.38, -0.6, 0.035));
                    if (m.small) return;
                    ctx.fillStyle = "#f4e3b8";
                    stars.forEach(([x, y, r], i) => {
                        const s = r * (0.75 + 0.5 * Math.sin(m.t * 1.7 + i * 2.1));
                        ctx.fillRect(x - s, y - s, s * 2, s * 2);
                    });
                }
            },
            { z: 0.9, draw: ctx => cut(ctx, far, "#1f6475", 0) },
            { z: 0.78, draw: ctx => cut(ctx, mid, "#123f52", 0.04) },
            {
                z: 0.62,
                draw(ctx, m) {
                    const glow = 1 + Math.sin(m.t * 7) * 0.02 + Math.sin(m.t * 11.3) * 0.02;
                    cut(ctx, ground, "#0b2536", 0.04);
                    ctx.fillStyle = "#4a3535";
                    ctx.fill(disc(0, 0.68, 1.12 * glow, 0.24 * glow));
                    ctx.fillStyle = "#8a4a30";
                    ctx.fill(disc(0, 0.69, 0.66 * glow, 0.14 * glow));
                    for (const p of people)
                        at(ctx, p.x - p.look * m.open * 0.7, p.y, p.s, 0, () => {
                            ctx.scale(p.look, 1);
                            person(ctx, m.t, p);
                        });
                    if (!m.small) cut(ctx, grass, "#071824", 0.04);
                }
            },
            {
                z: 0.55,
                draw(ctx, m) {
                    for (const log of logs) cut(ctx, log, "#5d3120", 0.02);
                    const k = 1 + m.open * 0.7;
                    cut(ctx, flamePath(m.t * 2, 0.34, 0.36 * k, 0.24), "#e2502a", 0);
                    cut(ctx, flamePath(m.t * 2.3 + 2, 0.42, 0.27 * k, 0.26), "#f78d2b", 0);
                    cut(ctx, flamePath(m.t * 2.6 + 4, 0.51, 0.17 * k, 0.26), "#ffd45c", 0);
                    for (const stone of stones) cut(ctx, stone, "#54424a", 0.015);
                    ctx.fillStyle = "#ffb347";
                    if (!m.small)
                        for (let i = 0; i < 9; i++) {
                            const p = (m.t * 0.42 + i / 9) % 1;
                            const s = 0.016 * (1 - p);
                            ctx.fillRect(
                                Math.sin(i * 5 + p * 5) * 0.2 * (0.4 + p),
                                0.2 - p * 1.15,
                                s,
                                s * 1.6
                            );
                        }
                }
            },
            {
                z: 0.34,
                draw(ctx, m) {
                    const p = beat(m.t, 6.5, 0.6, 3.4);
                    if (p > 0 && p < 1 && m.near < 0.9)
                        at(
                            ctx,
                            mix(-1.5, 1.5, p),
                            -0.32 + Math.sin(p * 5) * 0.14,
                            1,
                            Math.cos(p * 5) * 0.32,
                            () => {
                                cut(ctx, plane, "#fffaf0", 0.04);
                                cut(ctx, wing, "#cdbf9f", 0);
                            }
                        );
                }
            },
            { z: 0.2, draw: ctx => trunks.forEach(path => cut(ctx, path, "#071622", 0.06)) }
        ],
        door: {
            after: 4,
            x: 0,
            y: 0.5,
            r: 0.13,
            rise: 0.42,
            shape: t => place(flame(t * 2.6 + 4, 0.2), 0, 0, 1)
        }
    };
}
const reverse = (c: Contour) => {
    const out: Contour = [];
    for (let i = c.length - 2; i >= 0; i -= 2) out.push(c[i]!, c[i + 1]!);
    return out;
};

/* ---------------------------------------------------------------- KCDice: morning over the castle */

function kcdice(): World {
    const shield = curve(
        [
            -0.8, -0.62, -0.79, -0.1, -0.68, 0.34, -0.4, 0.74, 0, 1.06, 0.4, 0.74, 0.68, 0.34, 0.79,
            -0.1, 0.8, -0.62
        ],
        false,
        8
    );
    // The upper edge: two hollows and a tip, as on tournament shields.
    shield.push(
        0.8,
        -0.94,
        0.62,
        -0.86,
        0.42,
        -0.82,
        0.2,
        -0.86,
        0,
        -0.96,
        -0.2,
        -0.86,
        -0.42,
        -0.82,
        -0.62,
        -0.86,
        -0.8,
        -0.94
    );
    const cloud = (x: number, y: number, s: number) =>
        place(
            curve([
                -0.5, 0, -0.42, -0.12, -0.26, -0.12, -0.14, -0.26, 0.06, -0.24, 0.16, -0.12, 0.32,
                -0.16, 0.5, 0
            ]),
            x,
            y,
            s
        );
    const clouds = [
        pathOf(cloud(-0.5, -0.62, 0.7)),
        pathOf(cloud(0.7, -0.44, 0.55)),
        pathOf(cloud(1.6, -0.7, 0.8))
    ];
    const farHill = pathOf(
        curve([
            -3, 0.1, -1.7, -0.1, -0.9, 0.06, -0.2, -0.02, 0.7, 0.08, 1.4, -0.12, 3, 0.05, 3.2, 4, -3.2,
            4
        ])
    );
    const rock = pathOf(
        poly(
            "-1.05 0.7,-0.78 0.34 .05,-0.6 0.2,-0.44 0.19,0.44 0.17,0.62 0.24,0.8 0.42 .05,1.1 0.7,1.2 2,-1.2 2"
        )
    );
    const keep: [Path2D, string][] = [];
    const stone = (c: string, colour: string) => keep.push([pathOf(poly(c)), colour]);
    const battlement = (x: number, w: number, y: number, h: number, colour: string) => {
        const n = Math.round(w / 0.07);
        const c: Contour = [x, y + h, x, y];
        for (let i = 0; i < n; i++) {
            const a = x + (i * w) / n;
            const b = a + w / n;
            if (i % 2) c.push(a, y, b, y);
            else c.push(a, y - 0.05, b, y - 0.05);
        }
        c.push(x + w, y + h);
        keep.push([pathOf(c), colour]);
    };
    // The big tower with its timber gallery, seen on the start page of the game.
    stone("0.14 -0.42,0.42 -0.42,0.45 0.22,0.11 0.22", "#dccfb2");
    stone("0.33 -0.42,0.42 -0.42,0.45 0.22,0.35 0.22", "#b5a482");
    stone("0.07 -0.6,0.49 -0.6,0.49 -0.4,0.07 -0.4", "#6d4526");
    stone("0.36 -0.6,0.49 -0.6,0.49 -0.4,0.36 -0.4", "#4b2d18");
    stone("0.02 -0.58,0.28 -0.98,0.54 -0.58", "#b04a2f");
    stone("0.28 -0.98,0.54 -0.58,0.37 -0.58", "#7f3020");
    stone("-0.48 -0.16,-0.28 -0.16,-0.26 0.22,-0.5 0.22", "#dccfb2");
    stone("-0.34 -0.16,-0.28 -0.16,-0.26 0.22,-0.34 0.22", "#b5a482");
    stone("-0.54 -0.14,-0.38 -0.44,-0.22 -0.14", "#b04a2f");
    stone("-0.38 -0.44,-0.22 -0.14,-0.33 -0.14", "#7f3020");
    battlement(-0.3, 0.49, -0.06, 0.3, "#ece1c8");
    const slits = pathOf(
        box(0.2, -0.26, 0.025, 0.09),
        box(0.2, -0.05, 0.025, 0.09),
        box(-0.43, 0, 0.022, 0.08),
        box(0.15, -0.53, 0.04, 0.05),
        box(0.25, -0.53, 0.04, 0.05),
        box(0.4, -0.53, 0.04, 0.05)
    );
    const arch = (r: number) =>
        curve(
            [
                -r,
                r * 1.2,
                -r,
                -r * 0.1,
                -r * 0.62,
                -r * 0.85,
                0,
                -r * 1.2,
                r * 0.62,
                -r * 0.85,
                r,
                -r * 0.1,
                r,
                r * 1.2
            ],
            false,
            8
        );
    const frame = pathOf(place(arch(0.115), -0.055, 0.115));
    const gateHole = pathOf(place(arch(0.085), -0.055, 0.125));
    const near = pathOf(
        curve([
            -3, 0.3, -1.3, 0.24, -0.7, 0.44, -0.1, 0.56, 0.5, 0.46, 1.2, 0.28, 3, 0.36, 3.2, 4, -3.2, 4
        ])
    );
    const path = pathOf(
        curve([
            -0.13, 0.22, 0.02, 0.22, 0.1, 0.38, -0.06, 0.56, 0.2, 0.86, 0.3, 1.6, -0.5, 1.6, -0.3, 0.86,
            -0.24, 0.58, -0.06, 0.38
        ])
    );
    const trees = (
        [
            [-0.98, 0.34, 0.2],
            [-0.82, 0.42, 0.15],
            [-1.24, 0.3, 0.24],
            [0.72, 0.42, 0.17],
            [0.92, 0.36, 0.22],
            [1.2, 0.3, 0.26],
            [-0.62, 0.5, 0.11],
            [0.56, 0.48, 0.11]
        ] as const
    ).map(
        ([x, y, h], i) =>
            [
                pathOf(
                    curve([
                        x,
                        y - h,
                        x + h * 0.26,
                        y - h * 0.55,
                        x + h * 0.3,
                        y - h * 0.1,
                        x,
                        y + h * 0.05,
                        x - h * 0.3,
                        y - h * 0.1,
                        x - h * 0.26,
                        y - h * 0.55
                    ])
                ),
                i % 2 ? "#3f7048" : "#274d33"
            ] as const
    );
    const planks = [0, 1, 2, 3].map(i =>
        pathOf([-3, 0.7 + i * 0.17, 3, 0.68 + i * 0.17, 3, 0.86 + i * 0.17, -3, 0.88 + i * 0.17])
    );
    const bone: [string, string, string] = ["#f6ecd0", "#dcc99a", "#a98f5c"];
    const throws: [number, number, number, number, number][] = [
        [-0.36, 0.72, 0.115, 5, 0.3],
        [0.02, 0.8, 0.12, 1, -0.2],
        [0.38, 0.71, 0.11, 5, 0.12]
    ];
    return {
        body: [shield],
        gate: [0, 0],
        hole: () => [shield],
        plies: ["#8c2f22", "#2c3b22"],
        layers: [
            {
                z: 1,
                draw(ctx, m) {
                    wall(ctx, "#a8d3d6");
                    ctx.fillStyle = "#fff4d2";
                    ctx.fill(disc(-0.34, -0.5, 0.2));
                    clouds.forEach((c, i) =>
                        at(
                            ctx,
                            (((m.t * 0.022 * (i + 1) + i) % 2.6) - 1.1) * (m.small ? 0 : 1),
                            0,
                            1,
                            0,
                            () => cut(ctx, c, "#f7faf3", 0.03)
                        )
                    );
                    ctx.fillStyle = "#6fa79a";
                    ctx.fill(farHill);
                    if (m.small) return;
                    ctx.strokeStyle = "#22302c";
                    ctx.lineWidth = 0.012;
                    for (let i = 0; i < 4; i++) {
                        const p = (m.t * 0.05 + i * 0.055 + Math.floor(i / 2) * 0.4) % 1;
                        const flap = Math.sin(m.t * 9 + i * 2) * 0.022;
                        const x = mix(1.7, -1.7, p);
                        const y = -0.72 - i * 0.05 + Math.sin(p * 9 + i) * 0.08;
                        ctx.beginPath();
                        ctx.moveTo(x - 0.045, y - flap);
                        ctx.lineTo(x, y);
                        ctx.lineTo(x + 0.045, y - flap);
                        ctx.stroke();
                    }
                }
            },
            {
                z: 0.85,
                draw(ctx, m) {
                    cut(ctx, rock, "#4b7f55", 0.05);
                    for (const [p, colour] of keep) cut(ctx, p, colour, 0);
                    ctx.fillStyle = "#3b2416";
                    ctx.fill(slits);
                    cut(ctx, frame, "#b5a482", 0);
                    cut(ctx, gateHole, "#2a2a22", 0);
                    // Two flags in the wind.
                    for (const [x, y, s] of [
                        [0.28, -0.98, 1],
                        [-0.38, -0.44, 0.72]
                    ] as const) {
                        ctx.fillStyle = "#3b2416";
                        ctx.fillRect(x - 0.007, y - 0.22 * s, 0.014, 0.24 * s);
                        const top: number[] = [];
                        const low: number[] = [];
                        for (let i = 0; i <= 8; i++) {
                            const wave = Math.sin(m.t * 5 - i * 0.8) * 0.016 * (i / 4);
                            top.push(x + i * 0.034 * s, y + (-0.22 + wave) * s);
                            low.unshift(
                                x + i * 0.034 * s - (i === 8 ? 0.06 * s : 0),
                                y + (-0.09 + wave) * s
                            );
                        }
                        const tail = low.splice(0, 2);
                        cut(
                            ctx,
                            pathOf([
                                ...top,
                                tail[0]!,
                                tail[1]! - 0.065 * s,
                                x + 0.27 * s,
                                tail[1]!,
                                ...low
                            ]),
                            "#c4301f",
                            0
                        );
                    }
                }
            },
            {
                z: 0.66,
                draw(ctx, m) {
                    cut(ctx, near, "#2f5b3a", 0.05);
                    ctx.fillStyle = "#c9b27c";
                    ctx.fill(path);
                    if (!m.small) for (const [p, colour] of trees) cut(ctx, p, colour, 0.03);
                }
            },
            {
                z: 0.38,
                draw(ctx, m) {
                    planks.forEach((p, i) =>
                        cut(ctx, p, ["#6b4327", "#5d3921", "#6b4327", "#543219"][i]!, i ? 0 : 0.06)
                    );
                    throws.forEach(([x, y, s, value, turn], i) => {
                        const p = ease(beat(m.t, 5.4, 0.6 + i * 0.13, 0.7));
                        const [rx, ry] = SHOWS[value]!;
                        const lift = Math.sin(p * Math.PI) * 0.34;
                        ctx.fillStyle = "rgba(20,8,2,.4)";
                        ctx.fill(
                            disc(x + 0.03, y + s * 1.1, s * 1.3 * (1 - lift), s * 0.4 * (1 - lift))
                        );
                        die(
                            ctx,
                            x,
                            y - lift,
                            s,
                            rx + 0.55 + p * TAU,
                            ry - 0.4,
                            turn + p * TAU * (i % 2 ? 1 : -1),
                            bone,
                            "#3b2416",
                            0.17
                        );
                    });
                }
            }
        ],
        door: { after: 1, x: -0.055, y: 0.125, r: 0.085, shape: () => arch(1) }
    };
}

/* ---------------------------------------------------------------- Electro Ultraways: reels full of parts */

const parts: ((ctx: Ctx, on: boolean) => void)[] = [
    // LED
    (() => {
        const legs = pathOf(box(-0.055, 0.03, 0.022, 0.13), box(0.033, 0.03, 0.022, 0.1));
        const cap = pathOf(poly("-0.085 0.04,-0.085 -0.15 0.085,0.085 -0.15 0.085,0.085 0.04"));
        const rim = pathOf(box(-0.105, 0.02, 0.21, 0.04));
        const shine = pathOf(box(-0.05, -0.08, 0.025, 0.08));
        return (ctx, on) => {
            cut(ctx, legs, "#c98a1b", 0);
            cut(ctx, cap, on ? "#ff5a3c" : "#dc3325", 0.014);
            cut(ctx, rim, "#a8231a", 0);
            cut(ctx, shine, "#ffb09c", 0);
        };
    })(),
    // capacitor
    (() => {
        const legs = pathOf(box(-0.045, 0.1, 0.02, 0.08), box(0.025, 0.1, 0.02, 0.08));
        const can = pathOf(poly("-0.085 -0.14 .03,0.085 -0.14 .03,0.085 0.11 .03,-0.085 0.11 .03"));
        const band = pathOf(box(0.025, -0.13, 0.038, 0.23));
        const lid = pathOf(box(-0.085, -0.115, 0.17, 0.022));
        return ctx => {
            cut(ctx, legs, "#8d99a6", 0);
            cut(ctx, can, "#2f7fd0", 0.014);
            cut(ctx, band, "#e8eef2", 0);
            cut(ctx, lid, "#1c5796", 0);
        };
    })(),
    // resistor
    (() => {
        const wire = pathOf(box(-0.19, -0.011, 0.38, 0.022));
        const bone = pathOf(
            poly(
                "-0.12 -0.055 .03,-0.06 -0.055 .02,-0.04 -0.04,0.04 -0.04,0.06 -0.055 .02,0.12 -0.055 .03,0.12 0.055 .03,0.06 0.055 .02,0.04 0.04,-0.04 0.04,-0.06 0.055 .02,-0.12 0.055 .03"
            )
        );
        const bands = ["#a8231a", "#2f7fd0", "#c98a1b"].map(
            (c, i) => [pathOf(box(-0.085 + i * 0.065, -0.05, 0.024, 0.1)), c] as const
        );
        return ctx =>
            at(ctx, 0, 0, 1.05, -0.7, () => {
                cut(ctx, wire, "#8d99a6", 0);
                cut(ctx, bone, "#ecca86", 0.014);
                for (const [b, c] of bands) cut(ctx, b, c, 0);
            });
    })(),
    // chip
    (() => {
        const pins = pathOf(
            ...[-0.075, -0.025, 0.025, 0.075].flatMap(p => [
                box(p - 0.011, -0.15, 0.022, 0.3),
                box(-0.15, p - 0.011, 0.3, 0.022)
            ])
        );
        const body = pathOf(
            poly("-0.115 -0.115 .012,0.115 -0.115 .012,0.115 0.115 .012,-0.115 0.115 .012")
        );
        const core = pathOf(poly("-0.06 -0.06 .01,0.06 -0.06 .01,0.06 0.06 .01,-0.06 0.06 .01"));
        return (ctx, on) => {
            cut(ctx, pins, "#d98a2b", 0);
            cut(ctx, body, "#20405a", 0.014);
            cut(ctx, core, on ? "#ffd45c" : "#f2a02c", 0);
        };
    })(),
    // bolt
    (() => {
        const p = pathOf([
            0.045, -0.17, -0.1, 0.02, -0.02, 0.03, -0.055, 0.17, 0.1, -0.035, 0.015, -0.045
        ]);
        return (ctx, on) => cut(ctx, p, on ? "#ffd21f" : "#f6b51b", 0.014);
    })()
];

function electro(): World {
    const bolt = poly("0.3 -1.12,-0.74 0.14,-0.14 0.2,-0.42 1.12,0.74 -0.24,0.1 -0.3,0.62 -1.12");
    const strip = pathOf(box(-0.2, -9, 0.4, 18));
    const order = [
        [0, 3, 2, 1, 4],
        [4, 1, 0, 2, 3],
        [3, 4, 1, 0, 2],
        [1, 2, 4, 3, 0]
    ];
    const lanes: Contour[] = [
        [-1.6, -0.86, -0.86, -0.86, -0.7, -1.02, -0.7, -1.8],
        [-1.6, -0.62, -0.98, -0.62, -0.98, 0.3, -1.6, 0.3],
        [1.6, 0.8, 0.96, 0.8, 0.8, 0.96, 0.8, 1.8],
        [1.6, 0.5, 1.02, 0.5, 1.02, -0.4, 1.6, -0.4],
        [-0.3, 1.8, -0.3, 1.12, -0.52, 0.92, -1.6, 0.92],
        [0.34, -1.8, 0.34, -1.14, 0.52, -0.96, 1.6, -0.96]
    ];
    const lines = new Path2D();
    const pads = new Path2D();
    const holes = new Path2D();
    for (const l of lanes) {
        l.forEach((v, i) => i % 2 || (i ? lines.lineTo(v, l[i + 1]!) : lines.moveTo(v, l[1]!)));
        for (let i = 2; i < l.length - 2; i += 4) {
            trace(pads, ellipse(l[i]!, l[i + 1]!, 0.05, 0.05, 20));
            trace(holes, ellipse(l[i]!, l[i + 1]!, 0.022, 0.022, 14));
        }
    }
    const along = (l: Contour, p: number) => {
        let total = 0;
        for (let i = 2; i < l.length; i += 2)
            total += Math.hypot(l[i]! - l[i - 2]!, l[i + 1]! - l[i - 1]!);
        let rest = p * total;
        for (let i = 2; i < l.length; i += 2) {
            const d = Math.hypot(l[i]! - l[i - 2]!, l[i + 1]! - l[i - 1]!);
            if (rest <= d)
                return [mix(l[i - 2]!, l[i]!, rest / d), mix(l[i - 1]!, l[i + 1]!, rest / d)] as const;
            rest -= d;
        }
        return [l.at(-2)!, l.at(-1)!] as const;
    };
    const SPIN = 4.2;
    return {
        body: [bolt],
        gate: [0, 0],
        hole: () => [bolt],
        plies: ["#ffd21f", "#1d6b5c"],
        layers: [
            { z: 0.95, draw: ctx => wall(ctx, "#282c34") },
            {
                z: 0.8,
                draw(ctx, m) {
                    const round = Math.floor(m.t / SPIN);
                    order.forEach((symbols, i) => {
                        const p = beat(m.t, SPIN, 0.15 * i, 1.5 + i * 0.22);
                        // Runs, stops a little too far, falls back.
                        const go = p < 1 ? 1 - (1 - p) ** 2.6 + Math.sin(p * Math.PI) * 0.02 * p : 1;
                        const pos = (round * 11 + go * 11) * 0.44;
                        const x = (i - 1.5) * 0.44;
                        ctx.save();
                        ctx.translate(x, 0);
                        cut(ctx, strip, i % 2 ? "#f3f4f1" : "#ffffff", 0.05);
                        const win = p >= 1 && m.t % SPIN > 2.5 && m.t % SPIN < 4;
                        for (let k = -4; k <= 4; k++) {
                            const cell = Math.floor(pos / 0.44) - k;
                            const y = k * 0.44 + (((pos % 0.44) + 0.44) % 0.44);
                            if (Math.abs(y) > 1.5) continue;
                            const on = win && k === 0;
                            const s = on ? 1.12 + Math.sin(m.t * 14) * 0.07 : 1;
                            at(ctx, 0, y, s * 0.96, 0, () =>
                                parts[symbols[((cell % 5) + 5) % 5]!]!(ctx, on)
                            );
                        }
                        ctx.restore();
                    });
                }
            },
            {
                z: 0.42,
                draw(ctx, m) {
                    if (m.small) return;
                    ctx.lineJoin = "round";
                    ctx.strokeStyle = "#1d6b5c";
                    ctx.lineWidth = 0.05;
                    ctx.stroke(lines);
                    ctx.fillStyle = "#e0a63a";
                    ctx.fill(pads);
                    ctx.fillStyle = "#282c34";
                    ctx.fill(holes);
                    ctx.fillStyle = "#fff3b0";
                    lanes.forEach((l, i) => {
                        const p = (m.t * 0.7 + i * 0.37) % 1.6;
                        if (p > 1) return;
                        const [x, y] = along(l, i % 2 ? p : 1 - p);
                        ctx.fillRect(x - 0.028, y - 0.028, 0.056, 0.056);
                    });
                }
            }
        ],
        // Cut into the third reel like one of its signs. The reels stay in the picture all round it.
        door: { after: 1, x: 0.22, y: 0, r: 0.17, shape: () => bolt }
    };
}

/* ---------------------------------------------------------------- Owe Drahn 2: a die over Vienna, not open yet */

export const WORLDS: Record<string, () => World> = {
    "owe-drahn": oweDrahn,
    "tell-it": tellIt,
    kcdice,
    electro
};
