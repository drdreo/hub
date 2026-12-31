/** What stands in a box: its scene, brought to the graphics chip as a pile of cut sheets. */
import { autoWorld } from "../paper/auto";
import { pathOf, type Contour } from "../paper/shape";
import type { Moment, World } from "../paper/world";
import type { Game } from "../games";
import { clamp } from "../print/space";
import { hex, mix } from "../print/pieces";
import { inksOf, press, type Inks } from "./ink";
import { labelOf, rgb, type Rgb } from "./labels";
import { SCENES } from "./scenes";
import type { Peek, Stage } from "./stage";

/** Depth of a scene, in units of the scene for each unit of its own depth. */
export const DEEP = 0.95;
/** How thick the front is, the same way. */
const THICK = 0.27;
/** How much smaller its far side looks. */
export const FAN = 0.05;
/** How much more than the hole is drawn, for looking in from the side. */
const MORE = 0.4;

const pad = document.createElement("canvas");
const pen = pad.getContext("2d", { willReadFrequently: true })!;

/** Distance to the outline for every point of a grid: below 0 inside of the hole. */
function distances(shapes: Contour[], [left, top, w, h]: Peek["region"], cols: number, rows: number) {
    const out = new Float32Array(cols * rows);
    const lines: number[] = [];
    for (const c of shapes)
        for (let i = 0, j = c.length - 2; i < c.length; j = i, i += 2) {
            const [ax, ay, bx, by] = [c[j]!, c[j + 1]!, c[i]!, c[i + 1]!];
            const [dx, dy] = [bx - ax, by - ay];
            if (dx || dy) lines.push(ax, ay, dx, dy, 1 / (dx * dx + dy * dy));
        }
    const all = Float64Array.from(lines);
    for (let row = 0; row < rows; row++) {
        const y = top + ((row + 0.5) / rows) * h;
        for (let col = 0; col < cols; col++) {
            const x = left + ((col + 0.5) / cols) * w;
            let best = 99;
            let within = false;
            for (let i = 0; i < all.length; i += 5) {
                const px = x - all[i]!;
                const py = y - all[i + 1]!;
                const dx = all[i + 2]!;
                const dy = all[i + 3]!;
                let k = (px * dx + py * dy) * all[i + 4]!;
                k = k < 0 ? 0 : k > 1 ? 1 : k;
                const ex = px - dx * k;
                const ey = py - dy * k;
                const d = ex * ex + ey * ey;
                if (d < best) best = d;
                if (py < 0 !== py - dy < 0 && px < (dx * py) / dy) within = !within;
            }
            const d = Math.sqrt(best);
            out[row * cols + col] = within ? -d : d;
        }
    }
    return out;
}

/** A new game has only one colour. Its box is dark with it, inside there is light. */
const lit = (colour: string) => {
    const c = rgb(colour);
    const most = Math.max(...c, 0.12);
    return hex(mix(c.map(v => (v / most) * 0.82) as Rgb, [0.95, 0.8, 0.6], 0.12));
};

/** The pile of sheets on the graphics chip. */
interface Sheets {
    scale: number;
    width: number;
    height: number;
    pile: WebGLTexture;
    /** So many are drawn. */
    ready: number;
}

export class Inside {
    readonly world: World;
    readonly outline: Path2D;
    readonly peek: Peek;
    /** Layers that change with the time. */
    readonly lively: number[];
    /** The clock of this scene. */
    t: number;
    private sharp: Sheets | undefined;
    private later: Sheets | undefined;
    private fine: boolean | undefined;
    private next = 0;
    private readonly inks: Inks;
    private readonly hole: Contour[];

    constructor(
        private readonly stage: Stage,
        readonly game: Game,
        index: number
    ) {
        this.world = SCENES[game.slug]?.() ?? autoWorld({ ...game, landing: lit(game.landing) }, index);
        const label = labelOf(game);
        this.inks = inksOf(label.scene);
        this.t = index * 1.7 + 1.2;
        const { layers } = this.world;
        const shapes = (this.hole = label.hole ?? this.world.hole(0, 0));
        this.outline = pathOf(...shapes);
        const xs = shapes.flat().filter((_, i) => i % 2 === 0);
        const ys = shapes.flat().filter((_, i) => i % 2);
        const left = Math.min(...xs) - MORE;
        const top = Math.min(...ys) - MORE;
        const region: Peek["region"] = [
            left,
            top,
            Math.max(...xs) + MORE - left,
            Math.max(...ys) + MORE - top
        ];
        const { x, y, r } = label.cut;
        this.lively = layers.flatMap((l, i) => (l.draw.length > 1 ? [i] : []));
        this.peek = {
            dist: undefined as never,
            layers: undefined as never,
            deep: Float32Array.from(layers, l => l.z * DEEP),
            region,
            hole: [(x - 50) / 100, (y - 75) / 100, r / 100],
            ray: [0, 0],
            sway: [0, 0],
            thick: THICK,
            fan: [0, 0, FAN],
            plies: label.plies.map(rgb) as Peek["plies"],
            inset: [...label.inset],
            edge: rgb(label.tray),
            open: false
        };
    }

    /** From now on the canvas takes only the inks of this box. `rough` = the edges show the knife. */
    ink(ctx: CanvasRenderingContext2D, rough: boolean) {
        press(ctx, this.inks, rough ? 0.011 : 0);
    }

    /**
     * Makes the hole and all sheets, sharp enough for a unit of that many pixels. The first time at once, later one
     * sheet in each picture, see `refresh`: until all are ready the old ones stay.
     */
    cut(px: number) {
        const [, , w, h] = this.peek.region;
        const scale = [40, 56, 80, 112, 160, 224, 300].find(s => s >= px * 0.92) ?? 300;
        if (scale <= (this.later?.scale ?? this.sharp?.scale ?? 0)) return;
        const { gl } = this.stage;
        const size = { scale, width: Math.round(w * scale), height: Math.round(h * scale) };
        const count = this.world.layers.length;
        if (this.later) gl.deleteTexture(this.later.pile);
        const made = { ...size, pile: this.stage.pile(size.width, size.height, count), ready: 0 };
        if (this.sharp) this.later = made;
        else {
            for (; made.ready < count; made.ready++) this.draw(made.ready, made);
            this.swap(made);
        }
    }
    private swap(made: Sheets) {
        if (this.sharp) this.stage.gl.deleteTexture(this.sharp.pile);
        this.sharp = made;
        this.later = undefined;
        this.inset();
        // On a small box one coloured rim is enough.
        if (made.scale < 60) this.peek.inset = [0, this.peek.inset[0]];
        this.peek.layers = made.pile;
        this.measure(made.scale > 100);
    }
    /** For the way in: the edge of the hole is about to fill the window. */
    refine() {
        this.inset();
        this.measure(true);
    }
    private inset() {
        const own = labelOf(this.game).inset;
        this.peek.inset[0] = own[0];
        this.peek.inset[1] = own[1];
    }

    private measure(fine: boolean) {
        if (this.fine === fine || this.fine) return;
        this.fine = fine;
        const [, , w, h] = this.peek.region;
        const step = Math.max(w, h) / (fine ? 176 : 96);
        const [cols, rows] = [Math.round(w / step), Math.round(h / step)];
        const data = distances(this.hole, this.peek.region, cols, rows);
        this.peek.dist = this.stage.numbers(data, cols, rows, this.peek.dist);
    }

    private draw(i: number, { width, height, scale, pile }: Sheets) {
        if (pad.width !== width || pad.height !== height) {
            pad.width = width;
            pad.height = height;
        } else {
            pen.setTransform(1, 0, 0, 1, 0, 0);
            pen.clearRect(0, 0, width, height);
        }
        const [left, top] = this.peek.region;
        pen.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
        const m: Moment = { t: this.t, near: 0, open: 0, small: scale < 60 };
        pen.save();
        this.ink(pen, scale > 60);
        this.world.layers[i]!.draw(pen, m);
        pen.restore();
        this.stage.onPile(pile, i, pad);
    }

    /** A sharper pile is not finished yet. */
    get waits() {
        return !!this.later;
    }

    /** Draws the next sheet: one of the sharper pile, or the next one that lives. */
    refresh() {
        const { lively, later, sharp } = this;
        if (later) {
            this.draw(later.ready++, later);
            if (later.ready === this.world.layers.length) this.swap(later);
            return;
        }
        if (!lively.length || !sharp) return;
        this.next = (this.next + 1) % lively.length;
        this.draw(lively[this.next]!, sharp);
    }
    /** Which way you look into it: `ray` is how far to the side for each unit of depth. */
    look(ray: [number, number], rest: [number, number]) {
        this.peek.ray = [clamp(ray[0], -1.6, 1.6), clamp(ray[1], -1.6, 1.6)];
        this.peek.fan = [0, 0, FAN];
        this.peek.sway = [clamp(ray[0] - rest[0], -0.5, 0.5), clamp(ray[1] - rest[1], -0.5, 0.5)];
    }
}
