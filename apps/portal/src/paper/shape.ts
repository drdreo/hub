/** Shapes as flat point lists [x0, y0, x1, y1, ...], so that one shape serves as hole, edge, shadow and collision body. */
export type Contour = number[];

/** "x y r, x y r": a polygon, r rounds that corner. */
export function poly(text: string, jitter?: () => number): Contour {
    const corners = text.split(",").map(part => {
        const [x = 0, y = 0, r = 0] = part.trim().split(/\s+/).map(Number);
        return { x: x + (jitter?.() ?? 0), y: y + (jitter?.() ?? 0), r };
    });
    const out: Contour = [];
    corners.forEach((c, i) => {
        if (!c.r) return void out.push(c.x, c.y);
        const a = corners.at(i - 1)!;
        const b = corners[(i + 1) % corners.length]!;
        const la = Math.hypot(a.x - c.x, a.y - c.y);
        const lb = Math.hypot(b.x - c.x, b.y - c.y);
        const ra = Math.min(c.r, la / 2);
        const rb = Math.min(c.r, lb / 2);
        const ax = c.x + ((a.x - c.x) / la) * ra;
        const ay = c.y + ((a.y - c.y) / la) * ra;
        const bx = c.x + ((b.x - c.x) / lb) * rb;
        const by = c.y + ((b.y - c.y) / lb) * rb;
        const steps = 10;
        // A cubic with 0.55 handles is a quarter circle at right angles.
        for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            const u = 1 - t;
            const h = 0.55;
            const c1x = ax + (c.x - ax) * h;
            const c1y = ay + (c.y - ay) * h;
            const c2x = bx + (c.x - bx) * h;
            const c2y = by + (c.y - by) * h;
            out.push(
                u * u * u * ax + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * bx,
                u * u * u * ay + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * by
            );
        }
    });
    return out;
}

/** A soft line through points (Catmull-Rom). */
export function curve(points: number[], closed = true, steps = 8): Contour {
    const n = points.length / 2;
    const at = (i: number) => {
        const k = closed ? (i + n) % n : Math.min(n - 1, Math.max(0, i));
        return [points[k * 2]!, points[k * 2 + 1]!] as const;
    };
    const out: Contour = [];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
        const [[ax, ay], [bx, by], [cx, cy], [dx, dy]] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        for (let s = 0; s < steps; s++) {
            const t = s / steps;
            const one = (a: number, b: number, c: number, d: number) =>
                0.5 *
                (2 * b +
                    (c - a) * t +
                    (2 * a - 5 * b + 4 * c - d) * t * t +
                    (3 * b - a - 3 * c + d) * t ** 3);
            out.push(one(ax, bx, cx, dx), one(ay, by, cy, dy));
        }
    }
    if (!closed) out.push(...at(n - 1));
    return out;
}

export function ellipse(x: number, y: number, rx: number, ry = rx, steps = 40): Contour {
    const out: Contour = [];
    for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        out.push(x + Math.cos(a) * rx, y + Math.sin(a) * ry);
    }
    return out;
}

/** Moves, turns and scales a contour. */
export function place(c: Contour, x: number, y: number, sx = 1, turn = 0, sy = sx): Contour {
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const out: Contour = new Array(c.length);
    for (let i = 0; i < c.length; i += 2) {
        const px = c[i]! * sx;
        const py = c[i + 1]! * sy;
        out[i] = x + px * cos - py * sin;
        out[i + 1] = y + px * sin + py * cos;
    }
    return out;
}

type Pen = Pick<CanvasPath, "moveTo" | "lineTo" | "closePath">;
/** Adds a contour to a path. */
export function trace(pen: Pen, c: Contour, x = 0, y = 0, s = 1) {
    pen.moveTo(x + c[0]! * s, y + c[1]! * s);
    for (let i = 2; i < c.length; i += 2) pen.lineTo(x + c[i]! * s, y + c[i + 1]! * s);
    pen.closePath();
}
export function pathOf(...contours: Contour[]) {
    const path = new Path2D();
    for (const c of contours) trace(path, c);
    return path;
}

/** Small steady random numbers: the same picture on every visit. */
export function dice(seed: number) {
    let a = (seed * 2654435761) >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 before a, 1 after b, soft in between. */
export const ease = (v: number, a = 0, b = 1) => {
    const t = clamp((v - a) / (b - a));
    return t * t * (3 - 2 * t);
};
