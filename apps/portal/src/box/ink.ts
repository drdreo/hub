/**
 * Prints the scenes like the labels: only with the inks of the box, with the edge of a knife that was not steady, and
 * worn. The scenes are drawn with many paper colours. Here every one becomes the ink that is nearest to it.
 */
import { chance } from "../print/print";
import { clamp } from "../print/space";
import { rgb, type Rgb } from "./labels";

type Ctx = CanvasRenderingContext2D;
const own = <K extends "fillStyle" | "strokeStyle">(key: K) =>
    Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, key)!;
const FILL = own("fillStyle");
const STROKE = own("strokeStyle");
const fill = CanvasRenderingContext2D.prototype.fill;
const fillNow = (ctx: Ctx, rule: CanvasFillRule = "nonzero") =>
    (fill as (this: Ctx, rule: CanvasFillRule) => void).call(ctx, rule);

const read = (colour: string): Rgb | undefined => {
    if (/^#[\da-f]{6}$/i.test(colour)) return rgb(colour);
    const [, list] = /^rgb\(([^)]+)\)$/.exec(colour) ?? [];
    return list?.split(",").map(v => Number(v) / 255) as Rgb | undefined;
};
/** How different two colours look: the eye sees light first, then the hue. */
const apart = (a: Rgb, b: Rgb) => {
    const [r, g, l] = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const light = r * 0.3 + g * 0.59 + l * 0.11;
    return light * light * 3 + (r - light) ** 2 + (g - light) ** 2 + (l - light) ** 2;
};

export interface Inks {
    list: string[];
    known: Map<string, string>;
}
export const inksOf = (list: string[]): Inks => ({ list, known: new Map() });

function nearest(colour: string, inks: Inks) {
    let to = inks.known.get(colour);
    if (to === undefined) {
        const from = read(colour);
        to = colour;
        if (from) {
            let best = Infinity;
            for (const ink of inks.list) {
                const d = apart(from, rgb(ink));
                if (d < best) [best, to] = [d, ink];
            }
        }
        inks.known.set(colour, to);
    }
    return to;
}

const pressed = new WeakMap<Ctx, { inks: Inks | undefined; rough: number }>();
/** Rough = how far the knife slips, in units of the scene. 0 = steady. */
export function press(ctx: Ctx, inks: Inks | undefined, rough: number) {
    let state = pressed.get(ctx);
    if (!state) {
        const made = { inks, rough };
        state = made;
        pressed.set(ctx, made);
        for (const [key, native] of [
            ["fillStyle", FILL],
            ["strokeStyle", STROKE]
        ] as const)
            Object.defineProperty(ctx, key, {
                get: () => native.get!.call(ctx) as string,
                set: (colour: string | CanvasPattern) =>
                    native.set!.call(
                        ctx,
                        typeof colour === "string" && made.inks ? nearest(colour, made.inks) : colour
                    )
            });
        ctx.fill = (path?: Path2D | CanvasFillRule, rule?: CanvasFillRule) => {
            if (!(path instanceof Path2D)) return fillNow(ctx, path);
            fill.call(ctx, path, rule);
            const colour = FILL.get!.call(ctx) as string;
            if (!made.rough || colour[0] !== "#") return;
            // Broken lines along the edge: here a little more ink, there none.
            const line = STROKE.get!.call(ctx) as string;
            const { lineWidth, lineCap } = ctx;
            STROKE.set!.call(ctx, colour);
            ctx.lineWidth = made.rough;
            ctx.lineCap = "butt";
            ctx.setLineDash(KNIFE);
            ctx.lineDashOffset = lineWidth * 7;
            ctx.stroke(path);
            ctx.setLineDash([]);
            ctx.lineWidth = lineWidth;
            ctx.lineCap = lineCap;
            STROKE.set!.call(ctx, line);
        };
    }
    state.inks = inks;
    state.rough = rough;
}
const KNIFE = (() => {
    const random = chance(5);
    return Array.from({ length: 26 }, () => 0.02 + random() ** 2 * 0.2);
})();

const SIZE = 512;
let sheet: HTMLCanvasElement | undefined;
/** What years in a pocket do to ink: fibres, uneven colour, and places where it is gone. A tile without seams. */
export function wear() {
    if (sheet) return sheet;
    sheet = document.createElement("canvas");
    sheet.width = sheet.height = SIZE;
    const random = chance(29);
    /** Clouds of three sizes, the same mixture as on the labels, see `makeNoise` of the stage. */
    const mixed = (...sizes: [number, number][]) => {
        const out = new Float32Array(SIZE * SIZE).fill(-0.825);
        for (const [cells, weight] of sizes) {
            const grid = Float32Array.from({ length: cells * cells }, random);
            const steps = Array.from({ length: SIZE }, (_, i) => (i / SIZE) * cells);
            const from = Int32Array.from(steps);
            const part = Float32Array.from(steps, v => (v % 1) ** 2 * (3 - 2 * (v % 1)));
            for (let y = 0; y < SIZE; y++) {
                const upper = from[y]! * cells;
                const lower = ((from[y]! + 1) % cells) * cells;
                const fy = part[y]!;
                for (let x = 0; x < SIZE; x++) {
                    const l = from[x]!;
                    const r = l + 1 === cells ? 0 : l + 1;
                    const fx = part[x]!;
                    const top = grid[upper + l]! * (1 - fx) + grid[upper + r]! * fx;
                    const low = grid[lower + l]! * (1 - fx) + grid[lower + r]! * fx;
                    out[y * SIZE + x]! += (top + (low - top) * fy) * weight * 1.65;
                }
            }
        }
        return out;
    };
    const coarse = mixed([22, 0.4], [45, 0.35], [89, 0.25]);
    const fine = mixed([37, 0.4], [151, 0.35], [256, 0.25]);
    const ctx = sheet.getContext("2d")!;
    const image = ctx.createImageData(SIZE, SIZE);
    const ink = new Uint32Array(image.data.buffer);
    ink.forEach((_, i) => {
        const [n, f] = [coarse[i]!, fine[i]!];
        const grain = f * 0.4 + n * 0.3;
        // Bare paper: few places, with a hard edge.
        const gone = clamp((f * 0.62 + n * 0.4 - 0.27) / 0.07);
        const light = gone > 0 || grain > 0;
        const alpha = Math.max(gone * 0.42, Math.abs(grain) * (light ? 0.16 : 0.34));
        ink[i] = ((255 * alpha) << 24) | (light ? 0xceecfa : 0x080a18);
    });
    ctx.putImageData(image, 0, 0);
    return sheet;
}

const patterns = new WeakMap<Ctx, CanvasPattern>();
/** Wears off what is drawn on the canvas, and only that. `grow` = how close you are, `x`, `y` = where you fly to. */
export function wearOff(
    ctx: Ctx,
    width: number,
    height: number,
    grow: number,
    x: number,
    y: number,
    unit: number
) {
    let pattern = patterns.get(ctx);
    if (!pattern) patterns.set(ctx, (pattern = ctx.createPattern(wear(), "repeat")!));
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    // It comes closer with the scene, and finer grain takes its place before it is coarse.
    const level = Math.log2(grow);
    const part = level - Math.floor(level);
    for (const [scale, alpha] of [
        [2 ** part, 1 - part],
        [2 ** (part - 1), part]
    ] as const) {
        if (alpha < 0.02) continue;
        pattern.setTransform(new DOMMatrix([scale * unit, 0, 0, scale * unit, x, y]));
        ctx.globalAlpha = Math.sqrt(alpha);
        FILL.set!.call(ctx, pattern);
        ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
}
