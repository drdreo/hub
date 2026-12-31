/**
 * The lettering of the matchboxes. Every sign is a skeleton of corner points in a box of 1 x 1, drawn with one
 * even stroke. A corner with a third value is round. One skeleton gives many hands: `round` turns the same
 * letters from cut metal into soft poster letters, `nib` writes them with a broad pen.
 */
type Point = [number, number, 1?];
interface Sign {
    /** Width compared to a normal letter. */
    w: number;
    lines: Point[][];
    closed?: boolean;
}

const O: Point[] = [
    [0, 0, 1],
    [1, 0, 1],
    [1, 1, 1],
    [0, 1, 1]
];
const s = (w: number, ...lines: Point[][]): Sign => ({ w, lines });
const loop = (w: number, ...lines: Point[][]): Sign => ({ w, lines, closed: true });
// prettier-ignore
const SIGNS: Record<string, Sign> = {
    A: s(1, [[0, 1], [0, 0, 1], [1, 0, 1], [1, 1]], [[0, .6], [1, .6]]),
    B: loop(1, [[0, 0], [.94, 0, 1], [.94, .48, 1], [0, .48]], [[0, .48], [1, .48, 1], [1, 1, 1], [0, 1]]),
    C: s(.96, [[1, .3], [1, 0, 1], [0, 0, 1], [0, 1, 1], [1, 1, 1], [1, .7]]),
    D: loop(1, [[0, 0], [1, 0, 1], [1, 1, 1], [0, 1]]),
    E: s(.86, [[1, 0], [0, 0], [0, 1], [1, 1]], [[0, .49], [.86, .49]]),
    F: s(.82, [[1, 0], [0, 0], [0, 1]], [[0, .52], [.86, .52]]),
    G: s(1, [[1, .3], [1, 0, 1], [0, 0, 1], [0, 1, 1], [1, 1, 1], [1, .54], [.5, .54]]),
    H: s(1, [[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, .49], [1, .49]]),
    I: s(0, [[.5, 0], [.5, 1]]),
    J: s(.8, [[1, 0], [1, 1, 1], [0, 1, 1], [0, .68]]),
    K: s(1.02, [[0, 0], [0, 1]], [[1, -.02], [.1, .56]], [[.34, .4], [1, 1.02]]),
    L: s(.8, [[0, 0], [0, 1], [1, 1]]),
    M: s(1.32, [[0, 1], [0, 0], [.5, .62], [1, 0], [1, 1]]),
    N: s(1.04, [[0, 1], [0, 0], [1, 1], [1, 0]]),
    O: loop(1, O),
    P: s(.96, [[0, 1], [0, 0], [1, 0, 1], [1, .58, 1], [0, .58]]),
    Q: { ...loop(1, O, [[.56, .7], [1.04, 1.06]]) },
    R: s(1, [[0, 1], [0, 0], [1, 0, 1], [1, .55, 1], [0, .55]], [[.48, .55], [1, 1.02]]),
    S: s(.96, [[1, .28], [1, 0, 1], [0, 0, 1], [0, .49, 1], [1, .49, 1], [1, 1, 1], [0, 1, 1], [0, .72]]),
    T: s(.9, [[0, 0], [1, 0]], [[.5, 0], [.5, 1]]),
    U: s(1, [[0, 0], [0, 1, 1], [1, 1, 1], [1, 0]]),
    V: s(1.04, [[0, -.02], [.5, 1], [1, -.02]]),
    W: s(1.5, [[0, -.02], [.24, 1], [.5, .2], [.76, 1], [1, -.02]]),
    X: s(1.02, [[0, -.02], [1, 1.02]], [[1, -.02], [0, 1.02]]),
    Y: s(1.02, [[0, -.02], [.5, .54], [1, -.02]], [[.5, .5], [.5, 1]]),
    Z: s(.94, [[0, 0], [1, 0], [0, 1], [1, 1]]),
    0: loop(1, O),
    1: s(.46, [[0, .2], [.9, 0], [.9, 1]]),
    2: s(.96, [[0, .3], [0, 0, 1], [1, 0, 1], [1, .46, 1], [0, 1], [1, 1]]),
    3: s(.96, [[0, .27], [0, 0, 1], [1, 0, 1], [1, .48, 1], [.3, .48]], [[.3, .48], [1, .48, 1], [1, 1, 1], [0, 1, 1], [0, .73]]),
    4: s(1.04, [[.74, 1], [.74, 0], [0, .7], [1.08, .7]]),
    5: s(.96, [[.96, 0], [0, 0], [0, .43], [1, .43, 1], [1, 1, 1], [0, 1, 1], [0, .74]]),
    6: s(.98, [[1, .27], [1, 0, 1], [0, 0, 1], [0, 1, 1], [1, 1, 1], [1, .45, 1], [0, .45]]),
    7: s(.9, [[0, 0], [1, 0], [.34, 1]]),
    8: loop(1, [[.04, 0, 1], [.96, 0, 1], [.96, .48, 1], [.04, .48, 1]], [[0, .48, 1], [1, .48, 1], [1, 1, 1], [0, 1, 1]]),
    9: s(.98, [[0, .73], [0, 1, 1], [1, 1, 1], [1, 0, 1], [0, 0, 1], [0, .55, 1], [1, .55]]),
    ".": s(0, [[.5, .999], [.5, 1.001]]),
    ",": s(.12, [[1, .92], [0, 1.16]]),
    "'": s(0, [[.5, 0], [.5, .22]]),
    "-": s(.5, [[0, .52], [1, .52]]),
    "+": s(.76, [[0, .52], [1, .52]], [[.5, .26], [.5, .78]]),
    "!": s(0, [[.5, 0], [.5, .66]], [[.5, .999], [.5, 1.001]]),
    "?": s(.86, [[0, .27], [0, 0, 1], [1, 0, 1], [1, .5, 1], [.5, .5], [.5, .7]], [[.5, .999], [.5, 1.001]]),
    "&": s(1.1, [[1, 1.02], [.12, .3, 1], [.12, 0, 1], [.76, 0, 1], [.76, .36, 1], [0, .56, 1], [0, 1, 1], [.8, 1, 1], [.98, .56]]),
    "/": s(.7, [[1, -.04], [0, 1.04]]),
    ":": s(0, [[.5, .3], [.5, .302]], [[.5, .999], [.5, 1.001]]),
    "|": s(0, [[.5, -.1], [.5, 1.1]])
};

export interface Hand {
    /** Width of a normal letter compared to its height. */
    width?: number;
    /** Stroke compared to the height. */
    weight?: number;
    /** 0 = sharp corners, 1 = as round as the letter allows. */
    round?: number;
    /** Space between letters compared to the height. */
    gap?: number;
    /** Angle of a broad pen, for old writing. */
    nib?: number;
    /** Small push for each letter, so that it looks set by hand. */
    push?: (index: number) => { dy?: number; turn?: number; grow?: number };
}

/** Rounds the corners by hand, so that the same points serve the stroke and the pen. */
function trace(points: [number, number, 1?][], radius: number, closed: boolean): [number, number][] {
    const out: [number, number][] = [];
    const n = points.length;
    points.forEach((p, i) => {
        const before = points[(i + n - 1) % n]!;
        const after = points[(i + 1) % n]!;
        if (!p[2] || radius <= 0 || (!closed && (i === 0 || i === n - 1))) {
            out.push([p[0], p[1]]);
            return;
        }
        const a = Math.hypot(before[0] - p[0], before[1] - p[1]);
        const b = Math.hypot(after[0] - p[0], after[1] - p[1]);
        const r = Math.min(radius, a / (before[2] ? 2 : 1), b / (after[2] ? 2 : 1));
        const from = [
            p[0] + ((before[0] - p[0]) * r) / a,
            p[1] + ((before[1] - p[1]) * r) / a
        ] as const;
        const to = [p[0] + ((after[0] - p[0]) * r) / b, p[1] + ((after[1] - p[1]) * r) / b] as const;
        // Nearly a circle: a cubic with the usual 0.55 handle.
        const k = 0.552;
        const c1 = [from[0] + (p[0] - from[0]) * k, from[1] + (p[1] - from[1]) * k] as const;
        const c2 = [to[0] + (p[0] - to[0]) * k, to[1] + (p[1] - to[1]) * k] as const;
        for (let step = 0; step <= 8; step++) {
            const t = step / 8;
            const u = 1 - t;
            const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const;
            out.push([
                w[0] * from[0] + w[1] * c1[0] + w[2] * c2[0] + w[3] * to[0],
                w[0] * from[1] + w[1] * c1[1] + w[2] * c2[1] + w[3] * to[1]
            ]);
        }
    });
    return out;
}

const sizes = (hand: Hand) => ({
    width: hand.width ?? 0.56,
    weight: hand.weight ?? 0.19,
    gap: hand.gap ?? 0.1
});
const advance = (sign: string, hand: Hand) => {
    const { width, weight } = sizes(hand);
    if (sign === " ") return width * 0.62;
    const shape = SIGNS[sign] ?? SIGNS["?"]!;
    return shape.w === 0 ? weight : Math.max(weight * 1.5, width * shape.w);
};

export function measure(text: string, height: number, hand: Hand = {}) {
    const { gap } = sizes(hand);
    return [...text.toUpperCase()].reduce((sum, c) => sum + advance(c, hand) + gap, -gap) * height;
}

/** Writes with the current fill colour. x is the left edge, the middle or the right edge, y is the top. */
export function write(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    height: number,
    hand: Hand = {},
    align: "left" | "center" | "right" = "center"
) {
    const { weight, gap } = sizes(hand);
    let left =
        x - (align === "left" ? 0 : measure(text, height, hand) * (align === "center" ? 0.5 : 1));
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = weight * height;
    ctx.lineJoin = "miter";
    ctx.miterLimit = 2.4;
    [...text.toUpperCase()].forEach((c, index) => {
        const w = advance(c, hand) * height;
        const shape = c === " " ? undefined : (SIGNS[c] ?? SIGNS["?"]!);
        if (shape) {
            const push = hand.push?.(index) ?? {};
            const grow = push.grow ?? 1;
            ctx.save();
            ctx.translate(left + w / 2, y + height / 2 + (push.dy ?? 0) * height);
            ctx.rotate(push.turn ?? 0);
            ctx.scale(grow, grow);
            const line = weight * height;
            const nib = hand.nib;
            // The skeleton sits half a stroke inside, so that every letter ends exactly on the line.
            const inX =
                shape.w === 0 ? 0 : (nib === undefined ? line : line * Math.abs(Math.cos(nib))) / 2;
            const inY = (nib === undefined ? line : line * Math.abs(Math.sin(nib))) / 2;
            const spanX = w - inX * 2;
            const spanY = height - inY * 2;
            const radius = (hand.round ?? 1) * height * 0.5;
            for (const points of shape.lines) {
                const dot =
                    points.length === 2 &&
                    Math.abs(points[0]![1] - points[1]![1]) < 0.01 &&
                    shape.w === 0;
                if (dot) {
                    const cy = -height / 2 + inY + points[0]![1] * spanY;
                    ctx.fillRect(-line / 2, cy - line / 2, line, line);
                    continue;
                }
                const placed = points.map(
                    ([px, py, r]) =>
                        [-w / 2 + inX + px * spanX, -height / 2 + inY + py * spanY, r] as Point
                );
                const cut =
                    nib === undefined && !shape.closed
                        ? extend(placed, points, line, shape.w === 0)
                        : placed;
                const path = trace(cut, radius, !!shape.closed && points.length > 2);
                if (nib === undefined) {
                    ctx.beginPath();
                    path.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
                    if (shape.closed && points.length > 2) ctx.closePath();
                    ctx.stroke();
                } else {
                    if (shape.closed && points.length > 2) path.push(path[0]!);
                    const nx = (Math.cos(nib) * line) / 2;
                    const ny = (-Math.sin(nib) * line) / 2;
                    for (let i = 1; i < path.length; i++) {
                        const [ax, ay] = path[i - 1]!;
                        const [bx, by] = path[i]!;
                        const cross = (bx - ax) * ny - (by - ay) * nx;
                        const way = cross > 0 ? 1 : -1;
                        ctx.beginPath();
                        ctx.moveTo(ax + nx * way, ay + ny * way);
                        ctx.lineTo(bx + nx * way, by + ny * way);
                        ctx.lineTo(bx - nx * way, by - ny * way);
                        ctx.lineTo(ax - nx * way, ay - ny * way);
                        ctx.closePath();
                        ctx.fill();
                        ctx.lineWidth = line * 0.12;
                        ctx.stroke();
                    }
                }
            }
            ctx.restore();
        }
        left += w + gap * height;
    });
    ctx.restore();
}

/** Open ends on the top, bottom or side line reach the full height, a stroke would stop half a width short. */
function extend(placed: Point[], raw: Point[], line: number, single: boolean): Point[] {
    const end = (at: number, next: number): Point => {
        const [x, y] = placed[at]!;
        const [rx, ry] = raw[at]!;
        const [nx, ny] = raw[next]!;
        const upright = Math.abs(nx - rx) < 0.001;
        const flat = Math.abs(ny - ry) < 0.001;
        if (upright && (ry === 0 || ry === 1)) return [x, y + (ry === 0 ? -line : line) / 2];
        if (!single && flat && (rx === 0 || rx === 1)) return [x + (rx === 0 ? -line : line) / 2, y];
        return [x, y];
    };
    const out = [...placed];
    out[0] = end(0, 1);
    out[out.length - 1] = end(placed.length - 1, placed.length - 2);
    return out;
}

/** Breaks a line of words so that it fills a block well. */
export function wrap(text: string, height: number, width: number, hand: Hand = {}) {
    const lines: string[] = [];
    for (const word of text.split(" ")) {
        const last = lines.at(-1);
        if (last !== undefined && measure(`${last} ${word}`, height, hand) <= width) {
            lines[lines.length - 1] = `${last} ${word}`;
        } else lines.push(word);
    }
    return lines;
}

/** The height at which a word fills a width. */
export const fit = (text: string, width: number, most: number, hand: Hand = {}) =>
    Math.min(most, width / measure(text, 1, hand));
