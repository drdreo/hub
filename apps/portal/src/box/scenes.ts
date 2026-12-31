/** The scene of every game, fitted to its box. A game that is not here gets an automatic one. */
import { ellipse, pathOf, poly, type Contour } from "../paper/shape";
import { at, box, cut, disc, wall, type Ctx, type Moment, type World } from "../paper/world";
import { WORLDS } from "../paper/worlds";

const PIPS: [number, number][][] = [
    [[0, 0]],
    [
        [-1, -1],
        [1, 1]
    ],
    [
        [-1, -1],
        [0, 0],
        [1, 1]
    ],
    [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1]
    ],
    [
        [-1, -1],
        [1, -1],
        [0, 0],
        [-1, 1],
        [1, 1]
    ],
    [
        [-1, -1],
        [1, -1],
        [-1, 0],
        [1, 0],
        [-1, 1],
        [1, 1]
    ]
];

/** The big wheel in the Prater turns over the roofs of Vienna. Its cabins are dice. */
function prater(): World {
    const TAU = Math.PI * 2;
    const spokes = new Path2D();
    for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        spokes.moveTo(0, 0);
        spokes.lineTo(Math.cos(a) * 0.72, Math.sin(a) * 0.72);
    }
    const roofs = (y: number, step: number, from: number): Contour => {
        const out: Contour = [-4, 5, -4, y];
        for (let x = -3, i = from; x < 3; x += step, i++) {
            const high = y - [0.02, 0.13, 0.06, 0.2, 0.09, 0.15][i % 6]!;
            if (i % 3) out.push(x, high, x + step, high);
            else out.push(x, high, x + step / 2, high - step * 0.5, x + step, high);
        }
        return [...out, 4, y, 4, 5];
    };
    const far = pathOf(roofs(0.56, 0.26, 0));
    const near = pathOf(roofs(0.9, 0.34, 2));
    const spire = pathOf(
        poly(
            "-0.72 1.4,-0.72 0.42,-0.67 0.3,-0.66 0.06,-0.63 0.02,-0.6 -0.42,-0.57 0.02,-0.54 0.06,-0.53 0.3,-0.48 0.42,-0.1 0.42,-0.02 0.6,-0.02 1.4"
        )
    );
    const legs = pathOf(
        [-0.05, 0, 0.05, 0, 0.42, 1.3, 0.32, 1.3],
        [-0.05, 0, 0.05, 0, -0.32, 1.3, -0.42, 1.3]
    );
    const windows = pathOf(
        ...Array.from({ length: 18 }, (_, i) =>
            box(-1.5 + i * 0.17, 1.0 + ((i * 7) % 5) * 0.07, 0.045, 0.06)
        )
    );
    const beams = pathOf(
        ...Array.from({ length: 11 }, (_, i): Contour => {
            const [a, b] = [(i / 11) * TAU, ((i + 0.5) / 11) * TAU];
            return [0, 0, Math.cos(a) * 5, Math.sin(a) * 5, Math.cos(b) * 5, Math.sin(b) * 5];
        })
    );
    const wood = "#16211d";
    return {
        body: [ellipse(0, 0, 1)],
        gate: [0, 0],
        hole: () => [ellipse(0, 0, 1, 1, 72)],
        plies: ["#f1705b", "#16211d"],
        layers: [
            {
                z: 1,
                draw(ctx) {
                    wall(ctx, "#f6ecd6");
                    at(ctx, 0.34, 0.3, 1, 0.1, () => cut(ctx, beams, "#f7c9a6", 0));
                    cut(ctx, disc(0.34, 0.3, 0.34), "#f1705b", 0);
                }
            },
            { z: 0.85, draw: ctx => cut(ctx, far, "#e79a78", 0.03) },
            { z: 0.7, draw: ctx => cut(ctx, spire, "#12694e", 0.04) },
            {
                z: 0.5,
                draw(ctx, m) {
                    const turn = m.t * 0.26;
                    at(ctx, 0, -0.04, 1, turn, () => {
                        ctx.strokeStyle = wood;
                        ctx.lineWidth = 0.022;
                        ctx.stroke(spokes);
                        ctx.lineWidth = 0.05;
                        ctx.stroke(disc(0, 0, 0.72));
                        ctx.lineWidth = 0.022;
                        ctx.stroke(disc(0, 0, 0.62));
                    });
                    for (let i = 0; i < 8; i++) {
                        const a = turn + (i / 8) * TAU + 0.196;
                        at(ctx, Math.cos(a) * 0.72, Math.sin(a) * 0.72, 1, 0, () => {
                            cut(ctx, pathOf(box(-0.155, -0.155, 0.31, 0.31)), "#f6ecd6", 0.03);
                            const colour = i % 2 ? "#12694e" : wood;
                            cut(ctx, pathOf(box(-0.128, -0.128, 0.256, 0.256)), colour, 0);
                            ctx.fillStyle = "#f6ecd6";
                            for (const [x, y] of PIPS[i % 6]!)
                                ctx.fill(disc(x * 0.07, y * 0.07, 0.029));
                        });
                    }
                    cut(ctx, disc(0, -0.04, 0.1), wood, 0.02);
                }
            },
            {
                z: 0.36,
                draw(ctx) {
                    cut(ctx, legs, wood, 0.04);
                    cut(ctx, near, "#0c3a2c", 0.05);
                    ctx.fillStyle = "#f3b41f";
                    ctx.fill(windows);
                }
            }
        ],
        door: { after: 0, x: 0, y: 0, r: 0.1, shape: () => ellipse(0, 0, 1) }
    };
}

/** The drawer is higher than the holes for which the scenes were cut, so some need more at their lower end. */
function longer(
    make: () => World,
    layer: number,
    more: (ctx: Ctx, m: Moment, draw: () => void) => void
): World {
    const world = make();
    const old = world.layers[layer]!;
    const layers = [...world.layers];
    layers[layer] = { z: old.z, draw: (ctx, m) => more(ctx, m, () => old.draw(ctx, m)) };
    return { ...world, layers };
}

const table = () =>
    longer(WORLDS["kcdice"]!, 3, (ctx, _, draw) => {
        // The boards of the table go on.
        ctx.fillStyle = "#5d3921";
        ctx.fillRect(-4, 1.2, 8, 4);
        draw();
    });
const reels = () =>
    longer(WORLDS["electro"]!, 1, (ctx, m, draw) => {
        draw();
        if (!m.near || m.near >= 1) return;
        // The signs on the reels come again after five.
        ctx.beginPath();
        ctx.rect(-9, 1.54, 18, 2.2);
        ctx.clip();
        ctx.translate(0, 2.2);
        draw();
    });

export const SCENES: Record<string, () => World> = {
    ...WORLDS,
    kcdice: table,
    electro: reels,
    "owe-drahn-2": prater
};
