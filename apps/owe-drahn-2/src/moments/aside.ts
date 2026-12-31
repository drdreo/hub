/** Where the cup goes once it is lifted. It must never stand between a camera and the die. */
export interface P2 {
    x: number;
    y: number;
}
export interface Spot {
    x: number;
    z: number;
}
/** World to screen, in px. */
export type Project = (x: number, y: number, z: number) => P2;

/** px between two convex outlines, negative when they overlap. */
export function gap(a: P2[], b: P2[]) {
    let best = -Infinity;
    for (const poly of [a, b])
        for (let i = 0; i < poly.length; i++) {
            const p = poly[i]!,
                q = poly[(i + 1) % poly.length]!,
                len = Math.hypot(q.x - p.x, q.y - p.y);
            if (len < 1e-6) continue;
            const nx = (q.y - p.y) / len,
                ny = (p.x - q.x) / len,
                on = (s: P2[]) => s.map(v => v.x * nx + v.y * ny),
                [u, w] = [on(a), on(b)];
            best = Math.max(best, Math.min(...u) - Math.max(...w), Math.min(...w) - Math.max(...u));
        }
    return best;
}
/** Convex outline, so that every edge of it can be tried as a dividing line. */
export function hull(points: P2[]): P2[] {
    const s = [...points].sort((a, b) => a.x - b.x || a.y - b.y),
        turn = (o: P2, a: P2, b: P2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x),
        half = (list: P2[]) => {
            const out: P2[] = [];
            for (const p of list) {
                while (out.length > 1 && turn(out.at(-2)!, out.at(-1)!, p) <= 0) out.pop();
                out.push(p);
            }
            return out.slice(0, -1);
        };
    return [...half(s), ...half(s.reverse())];
}
/** What a round thing between two heights covers on the screen. */
export const shadowOf = (see: Project, at: Spot, r: number, low: number, high: number) =>
    hull(
        Array.from({ length: 20 }, (_, i) => {
            const a = ((i % 10) / 10) * Math.PI * 2;
            return see(at.x + Math.cos(a) * r, i < 10 ? low : high, at.z + Math.sin(a) * r);
        })
    );

interface Wish {
    /** Where the die lies. */ die: Spot;
    /** Every way somebody looks at it until the cup leaves again. */ views: Project[];
    /** How far out it may stand. Further out it covers the numbers. */ reach: number;
    /** The cup's radius and what it takes up in height. */ r: number;
    low: number;
    high: number;
    /** Things on the table that had better stay in sight. */ keep?: Spot[];
    /** px of table that have to show between cup and die. */ air?: number;
}
/** The nearest place beside the die from which the cup hides nothing of it, for every view. */
export function aside(w: Wish): Spot {
    const air = w.air ?? 10,
        dies = w.views.map(v => shadowOf(v, w.die, 0.62, 0, 0.9)),
        keep = (w.keep ?? []).map(k => w.views.map(v => shadowOf(v, k, 0.5, 0, 0.72)));
    let best: Spot = { x: w.die.x > 0 ? -w.reach : w.reach, z: 0 },
        least = Infinity;
    for (let d = 1.9; d <= 4.3; d += 0.4)
        for (let i = 0; i < 16; i++) {
            const a = (i / 16) * Math.PI * 2,
                at = { x: w.die.x + Math.cos(a) * d, z: w.die.z + Math.sin(a) * d },
                out = Math.hypot(at.x, at.z);
            if (out > 3.5) continue;
            const cups = w.views.map(v => shadowOf(v, at, w.r, w.low, w.high)),
                free = Math.min(...cups.map((c, n) => gap(c, dies[n]!))),
                hidden = keep.filter(k => k.some((s, n) => gap(cups[n]!, s) < 0)).length,
                cost =
                    d +
                    Math.max(0, air - free) * 4 +
                    Math.max(0, out - w.reach) * 2.5 +
                    hidden * 3 +
                    // Behind the die it would hide the numbers there, in front of it the thrower's own.
                    Math.abs(Math.sin(a)) * 0.5;
            if (cost < least) [least, best] = [cost, at];
        }
    return best;
}
