/**
 * A printed sheet with three plates, one spot colour each. The red, green and blue channel of the canvas hold how
 * much ink plate 0, 1 and 2 carry. The shader inks them, so plates can overprint, slip and wear off.
 */
import { write, type Hand } from "./letters";

export type Plate = 0 | 1 | 2;
const INK = ["#f00", "#0f0", "#00f"] as const;
const BARE = ["#0ff", "#f0f", "#ff0"] as const;

/** Fills or strokes something. The colour is set already. */
export type Draw = (ctx: CanvasRenderingContext2D) => void;

export class Print {
    constructor(readonly ctx: CanvasRenderingContext2D) {}

    /** Adds ink. */
    ink(plate: Plate, draw: Draw) {
        this.work("lighter", INK[plate], draw);
        return this;
    }
    /** Cuts out of one plate, or out of all of them down to the paper. */
    cut(plate: Plate | "all", draw: Draw) {
        this.work("multiply", plate === "all" ? "#000" : BARE[plate], draw);
        return this;
    }
    /** Lays ink on bare paper, as if the other plates were cut out below it. */
    solo(plate: Plate, draw: Draw) {
        return this.cut("all", draw).ink(plate, draw);
    }
    text(plate: Plate | "paper", text: string, x: number, y: number, height: number, hand?: Hand) {
        const draw: Draw = ctx => write(ctx, text, x, y, height, hand);
        return plate === "paper" ? this.cut("all", draw) : this.ink(plate, draw);
    }
    private work(mode: GlobalCompositeOperation, colour: string, draw: Draw) {
        const { ctx } = this;
        ctx.save();
        ctx.globalCompositeOperation = mode;
        ctx.fillStyle = colour;
        ctx.strokeStyle = colour;
        ctx.lineJoin = "miter";
        ctx.beginPath();
        draw(ctx);
        ctx.restore();
    }
}

const run =
    (path: Draw): Draw =>
    ctx => {
        ctx.beginPath();
        path(ctx);
        ctx.fill();
    };
export const all =
    (...draws: Draw[]): Draw =>
    ctx =>
        draws.forEach(draw => draw(ctx));
export const rect = (x: number, y: number, w: number, h: number) => run(ctx => ctx.rect(x, y, w, h));
export const disc = (x: number, y: number, r: number) => run(ctx => ctx.arc(x, y, r, 0, Math.PI * 2));
export const oval = (x: number, y: number, rx: number, ry: number, turn = 0) =>
    run(ctx => ctx.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2));
export const ring =
    (x: number, y: number, r: number, width: number): Draw =>
    ctx => {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.lineWidth = width;
        ctx.stroke();
    };
/** Straight cuts through a list of x, y, x, y ... */
export const poly = (...n: number[]) =>
    run(ctx => {
        for (let i = 0; i < n.length; i += 2) ctx.lineTo(n[i]!, n[i + 1]!);
        ctx.closePath();
    });
export const line =
    (width: number, ...n: number[]): Draw =>
    ctx => {
        ctx.beginPath();
        for (let i = 0; i < n.length; i += 2) ctx.lineTo(n[i]!, n[i + 1]!);
        ctx.lineWidth = width;
        ctx.stroke();
    };
/** An SVG path. */
export const shape = (d: string): Draw => {
    const path = new Path2D(d);
    return ctx => ctx.fill(path);
};
export const at =
    (x: number, y: number, draw: Draw, turn = 0, grow = 1, growY = grow): Draw =>
    ctx => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(turn);
        ctx.scale(grow, growY);
        draw(ctx);
        ctx.restore();
    };
/** Wedges from the middle, the paper between them stays free. */
export const rays = (x: number, y: number, r: number, count: number, turn = 0, part = 0.5) =>
    run(ctx => {
        for (let i = 0; i < count; i++) {
            const a = turn + (i / count) * Math.PI * 2;
            const b = a + (part / count) * Math.PI * 2;
            ctx.moveTo(x, y);
            ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
            ctx.lineTo(x + Math.cos(b) * r, y + Math.sin(b) * r);
            ctx.closePath();
        }
    });
export const star = (
    x: number,
    y: number,
    r: number,
    inner: number,
    count: number,
    turn = -Math.PI / 2
) =>
    run(ctx => {
        for (let i = 0; i < count * 2; i++) {
            const a = turn + (i / count) * Math.PI;
            const d = i % 2 ? r * inner : r;
            ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
        }
        ctx.closePath();
    });
export const inside =
    (clip: Draw, draw: Draw): Draw =>
    ctx => {
        ctx.save();
        ctx.beginPath();
        clip(ctx);
        ctx.clip();
        draw(ctx);
        ctx.restore();
    };

/** Pips of a die face in a square from -1 to 1. */
// prettier-ignore
export const PIPS: [number, number][][] = [
    [[0, 0]],
    [[-1, -1], [1, 1]],
    [[-1, -1], [0, 0], [1, 1]],
    [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
    [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]]
];

/** The same numbers for the same seed. */
export function chance(seed: number) {
    let a = Math.imul(seed + 1, 2654435761) | 0;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
