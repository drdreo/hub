/** What a world is made of, and the few tools to cut its pieces. */
import { clamp, ellipse, pathOf, trace, type Contour } from "./shape";

export type Ctx = CanvasRenderingContext2D;
export interface Moment {
    /** Seconds. */
    t: number;
    /** 0 = seen through the hole, 1 = right in front of the door to the game. */
    near: number;
    /** How far the door is open. */
    open: number;
    /** On the sheet the world is only a coin big: leave out the small things. */
    small: boolean;
}
interface Layer {
    /** Depth behind the sheet, the sheet is 0 and the viewer stands at -1. */
    z: number;
    draw(ctx: Ctx, m: Moment): void;
}
/** The unit of a world is the radius of its hole, (0, 0) its middle. Colours run far over the edge. */
export interface World {
    /** The hole in the sheet. `calm` = the shape for the way in, with an open middle. */
    hole(t: number, calm: number): Contour[];
    /** Part of the hole that never changes, for the layout. */
    body: Contour[];
    /** Where the way in crosses the sheet. */
    gate: [number, number];
    /** From far to near. */
    layers: Layer[];
    /** Two more sheets right behind the paper, they fly by on the way in. */
    plies: [string, string];
    /** Opening to the live game: it goes through everything up to layer `after`. */
    door: {
        after: number;
        x: number;
        y: number;
        r: number;
        shape(t: number): Contour;
        /** While the game is not ready the camera looks this much higher. */
        rise?: number;
    };
}

const SHADE = "rgba(8,10,14,.3)";
/** A piece of paper that lies a little above what is behind it. */
export function cut(
    ctx: Ctx,
    path: Path2D,
    colour: string,
    lift = 0.03,
    rule: CanvasFillRule = "nonzero"
) {
    if (lift) {
        ctx.translate(lift * 0.7, lift);
        ctx.fillStyle = SHADE;
        ctx.fill(path, rule);
        ctx.translate(-lift * 0.7, -lift);
    }
    ctx.fillStyle = colour;
    ctx.fill(path, rule);
}
export function at(ctx: Ctx, x: number, y: number, scale: number, turn: number, draw: () => void) {
    ctx.save();
    ctx.translate(x, y);
    if (turn) ctx.rotate(turn);
    if (scale !== 1) ctx.scale(scale, scale);
    draw();
    ctx.restore();
}
export const box = (x: number, y: number, w: number, h: number): Contour => [
    x,
    y,
    x + w,
    y,
    x + w,
    y + h,
    x,
    y + h
];
export const wall = (ctx: Ctx, colour: string) => {
    ctx.fillStyle = colour;
    ctx.fillRect(-9, -9, 18, 18);
};

export function shade(hex: string, by: number) {
    const n = parseInt(hex.slice(1), 16);
    const to = by > 0 ? 255 : 0;
    const k = Math.abs(by);
    return `rgb(${[16, 8, 0].map(s => Math.round(((n >> s) & 255) * (1 - k) + to * k)).join()})`;
}

const PIPS: Record<number, [number, number][]> = {
    1: [[0, 0]],
    2: [
        [-0.45, -0.45],
        [0.45, 0.45]
    ],
    3: [
        [-0.5, -0.5],
        [0, 0],
        [0.5, 0.5]
    ],
    4: [
        [-0.45, -0.45],
        [0.45, -0.45],
        [-0.45, 0.45],
        [0.45, 0.45]
    ],
    5: [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0, 0],
        [-0.5, 0.5],
        [0.5, 0.5]
    ],
    6: [
        [-0.45, -0.55],
        [0.45, -0.55],
        [-0.45, 0],
        [0.45, 0],
        [-0.45, 0.55],
        [0.45, 0.55]
    ]
};
/** Axes of a face: normal, right, down. */
const FACES: [number, [number, number, number], [number, number, number], [number, number, number]][] =
    [
        [1, [0, 0, 1], [1, 0, 0], [0, 1, 0]],
        [6, [0, 0, -1], [-1, 0, 0], [0, 1, 0]],
        [3, [1, 0, 0], [0, 0, -1], [0, 1, 0]],
        [4, [-1, 0, 0], [0, 0, 1], [0, 1, 0]],
        [2, [0, -1, 0], [1, 0, 0], [0, 0, 1]],
        [5, [0, 1, 0], [1, 0, 0], [0, 0, -1]]
    ];
/** Which turn shows a number to the viewer. */
export const SHOWS: Record<number, [number, number]> = {
    1: [0, 0],
    6: [0, Math.PI],
    3: [0, Math.PI / 2],
    4: [0, -Math.PI / 2],
    2: [-Math.PI / 2, 0],
    5: [Math.PI / 2, 0]
};
/** A real die, turned around x, then y, then on the table z. Three tones of paper. */
export function die(
    ctx: Ctx,
    x: number,
    y: number,
    s: number,
    rx: number,
    ry: number,
    rz: number,
    tones: [string, string, string],
    pip: string,
    pipSize = 0.2
) {
    const [cx, sx, cy, sy, cz, sz] = [rx, ry, rz].flatMap(a => [Math.cos(a), Math.sin(a)]) as [
        number,
        number,
        number,
        number,
        number,
        number
    ];
    const turn = ([a, b, c]: readonly [number, number, number]) => {
        const x1 = a * cy + c * sy;
        const z1 = c * cy - a * sy;
        const y2 = b * cx - z1 * sx;
        const z2 = b * sx + z1 * cx;
        return [x1 * cz - y2 * sz, x1 * sz + y2 * cz, z2] as const;
    };
    for (const [value, normal, right, down] of FACES) {
        const n = turn(normal);
        if (n[2] < 0.02) continue;
        const r = turn(right);
        const d = turn(down);
        const point = (u: number, v: number) =>
            [x + (n[0] + r[0] * u + d[0] * v) * s, y + (n[1] + r[1] * u + d[1] * v) * s] as const;
        // Light comes from the upper left.
        const light = n[2] * 0.75 - n[1] * 0.5 - n[0] * 0.35;
        ctx.fillStyle = tones[light > 0.62 ? 0 : light > 0.2 ? 1 : 2];
        const face = new Path2D();
        const k = 0.8;
        [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1]
        ].forEach(([u, v], i) => {
            // Before the corner, round it, after the corner.
            const [a, b] =
                i % 2
                    ? [
                          [u! * k, v!],
                          [u!, v! * k]
                      ]
                    : [
                          [u!, v! * k],
                          [u! * k, v!]
                      ];
            if (i) face.lineTo(...point(a![0]!, a![1]!));
            else face.moveTo(...point(a![0]!, a![1]!));
            face.quadraticCurveTo(...point(u!, v!), ...point(b![0]!, b![1]!));
        });
        face.closePath();
        ctx.fill(face);
        // Fills the hair line between two faces.
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = s * 0.035;
        ctx.stroke(face);
        ctx.fillStyle = pip;
        const dots = new Path2D();
        for (const [u, v] of PIPS[value]!) {
            const size = value === 1 ? pipSize * 1.4 : pipSize;
            const round: Contour = [];
            for (let i = 0; i < 20; i++) {
                const a = (i / 20) * Math.PI * 2;
                round.push(...point(u + Math.cos(a) * size, v + Math.sin(a) * size));
            }
            trace(dots, round);
        }
        ctx.fill(dots);
    }
}

export const disc = (x: number, y: number, rx: number, ry = rx) => pathOf(ellipse(x, y, rx, ry, 56));
/** 0..1 inside a window of a repeating time, else 0 or 1 at its ends. */
export const beat = (t: number, every: number, from: number, long: number) =>
    clamp(((((t % every) + every) % every) - from) / long);
