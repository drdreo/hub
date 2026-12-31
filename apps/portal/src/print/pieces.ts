/** Colours and the pieces that several labels share. */
import { type Game } from "../games";
import { all, at, disc, line, PIPS, poly, rect, type Draw, type Plate, type Print } from "./print";

export type Rgb = [number, number, number];
export const rgb = (hex: string): Rgb => {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
export const hex = (c: Rgb) =>
    "#" +
    c
        .map(v =>
            Math.round(Math.min(1, Math.max(0, v)) * 255)
                .toString(16)
                .padStart(2, "0")
        )
        .join("");
export const mix = (a: Rgb, b: Rgb, k: number) => a.map((v, i) => v + (b[i]! - v) * k) as Rgb;

/** A die in the way of a woodcut: three sides, seen from above. `size` is half its width. */
export function cube(
    p: Print,
    x: number,
    y: number,
    size: number,
    turn: number,
    sides: [number, number, number],
    dark: Plate,
    shade: Plate
) {
    const h = size * 0.58;
    const tall = size * 1.16;
    const put = (d: Draw) => at(x, y, d, turn);
    const rim = size * 0.1;
    const right = poly(size, -h, 0, 0, 0, tall, size, h);
    p.cut("all", put(poly(0, -tall, size, -h, size, h, 0, tall, -size, h, -size, -h)));
    p.ink(shade, put(right));
    p.ink(
        dark,
        put(
            all(
                line(rim, size, -h, size, h, 0, tall, -size, h, -size, -h, 0, -tall, size, -h, size, h),
                line(rim, -size, -h, 0, 0, size, -h),
                line(rim, 0, 0, 0, tall)
            )
        )
    );
    const face =
        (value: number, a: number, b: number, c: number, d: number, ox: number, oy: number): Draw =>
        ctx => {
            ctx.save();
            ctx.transform(a, b, c, d, ox, oy);
            for (const [px, py] of PIPS[value - 1]!)
                disc(px * size * 0.5, py * size * 0.5, size * 0.2)(ctx);
            ctx.restore();
        };
    p.ink(dark, put(face(sides[0], 0.5, 0.29, -0.5, 0.29, 0, -h)));
    p.ink(dark, put(face(sides[1], 0.5, 0.29, 0, 0.58, -size / 2, h * 0.5)));
    p.ink(dark, put(face(sides[2], 0.5, -0.29, 0, 0.58, size / 2, h * 0.5)));
}

export const fir = (x: number, y: number, h: number, w: number): Draw => {
    const right: number[] = [];
    const left: number[] = [];
    for (let i = 1; i <= 4; i++) {
        const v = y - h + (h * 0.9 * i) / 4;
        const half = (w / 2) * (0.25 + (0.75 * i) / 4);
        right.push(x + half, v, x + half * 0.45, v - h * 0.035);
        left.unshift(x - half * 0.45, v - h * 0.035, x - half, v);
    }
    return all(poly(x, y - h, ...right, ...left), rect(x - w * 0.06, y - h * 0.14, w * 0.12, h * 0.14));
};

export const plane: Draw = all(poly(-11, -1, 12, -8, -1, 4), poly(1, 5, 12, -8, 4, 9));
export const CROWN = [-19, 9, -22, -9, -12, -1, -7.5, -13, 0, -2, 7.5, -13, 12, -1, 22, -9, 19, 9];

export const numberOf = (game: Game) => {
    const own = /(\d+)\s*$/.exec(game.name)?.[1];
    return own ? Number(own) : [...game.slug].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 997, 7);
};
