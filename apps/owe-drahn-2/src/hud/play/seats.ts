/** Where people sit on a phone held upright, and where their names go. In degrees and px, nothing 3D in here. */

/** The most people that fit on the far side of the table, you included. From nine on they sit all around. */
export const ARC = 8;
/** On a short phone the count covers this part of the far side, so nobody sits there. */
const COUNT = { from: -44, to: -12 };
/** With names over the pictures there is less room still. By number of others. */
const NAMED = [[], [0], [-66, 24], [-70, 0, 54], [-72, -12, 30, 72], [-72, -14, 14, 43, 72]];

/**
 * How far round somebody sits: 0 is opposite, minus is left, 180 is me. `i` counts from me in turn order.
 * `short`: the phone is so short that the count hangs in front of the far side.
 */
export function degrees(i: number, n: number, short: boolean): number {
    if (!i) return 180;
    const others = n - 1,
        gap = COUNT.to - COUNT.from,
        skip = (deg: number) => (deg > COUNT.from ? deg + gap : deg);
    if (n > ARC) return short ? skip(-180 + ((360 - gap) * i) / n) : -180 + (360 * i) / n;
    if (short && NAMED[others]) return NAMED[others][i - 1]!;
    if (short) return skip(-88 + ((156 - gap) * (i - 1)) / (others - 1));
    if (others < 2) return 0;
    const half = Math.min(NAMED[others] ? 74 : 64, 27 * (others - 1));
    return -half + (2 * half * (i - 1)) / (others - 1);
}

export interface Box {
    /** Left and upper edge. */ x: number;
    y: number;
    w: number;
    h: number;
}
export interface Name {
    /** The middle and the lower edge of where it would like to be. */ x: number;
    y: number;
    w: number;
    h: number;
    /** This one stays closest to its picture. */ first?: boolean;
}
/** The ring with the numbers, seen from the camera: its middle, and how far it reaches from there. */
export interface Oval {
    x: number;
    y: number;
    a: number;
    b: number;
}
const EDGE = 5,
    AIR = 4;
/** With a sum above this, somebody stands on something. */
const CROWDED = 420;
/** 1 = the box just touches the edge from outside, 0 = it covers the middle. */
export const outside = (b: Box, o: Oval, air = 0) => {
    const near = (mid: number, from: number, to: number) => Math.min(to, Math.max(from, mid)) - mid;
    return Math.hypot(
        near(o.x, b.x - air, b.x + b.w + air) / o.a,
        near(o.y, b.y - AIR, b.y + b.h + AIR) / o.b
    );
};
const share = (a: Box, b: Box, air = 0) =>
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + air) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + air);
/**
 * Finds a place for every name: near its picture, never on another name or on something in `taken`, inside the
 * edges, and off other people's pictures where that is possible. Nobody may stand on a number, whatever else has to
 * give way. Gives back the left and upper edge of each.
 */
export function arrange(
    names: Name[],
    width: number,
    taken: Box[],
    pictures: Box[],
    ring?: Oval
): Box[] {
    const left = names.map((_, i) => i).sort((a, b) => names[a]!.x - names[b]!.x),
        orders = [left, [...left].reverse()].map(o => [
            ...o.filter(i => names[i]!.first),
            ...o.filter(i => !names[i]!.first)
        ]);
    /** Every spot for every name, the nearest free ones first. What the other names cost comes on top. */
    const spots = names.map((t, i) => {
        const all: { b: Box; c: number }[] = [];
        const range = (from: number, to: number, mid: number, least: number, most: number) => {
            const at = new Set<number>();
            for (let d = from; d <= to; d += 6) at.add(Math.min(most, Math.max(least, mid + d)));
            return [...at];
        };
        for (const y of range(-150, 60, t.y - t.h, EDGE, Infinity))
            for (const x of range(-186, 186, t.x - t.w / 2, EDGE, width - EDGE - t.w)) {
                const b = { x, y, w: t.w, h: t.h },
                    dy = y - t.y + t.h;
                let c = Math.abs(x - t.x + t.w / 2) + Math.abs(dy) * 1.2 + (dy > 0 ? dy : 0);
                if (ring) {
                    // The cup and the clock hang over the sides of whoever is on turn.
                    const d = outside(b, ring, t.first ? 12 : AIR);
                    if (d < 1) c += 4000 + 8000 * (1 - d);
                }
                for (const o of taken) c += share(b, o, AIR) * 4;
                for (const [k, o] of pictures.entries()) c += share(b, o) * (k === i ? 0.05 : 0.14);
                all.push({ b, c });
            }
        return all.sort((a, b) => a.c - b.c);
    });
    let best: Box[] = [],
        least = Infinity;
    /** Puts the next name where it costs least, given the ones that have a place already. */
    const put = (i: number, at: Box[]): [Box, number] => {
        let spot = spots[i]![0]!.b,
            cost = Infinity;
        for (const { b, c: alone } of spots[i]!) {
            if (alone >= cost) break;
            let c = alone;
            for (const [k, o] of at.entries()) {
                if (!o) continue;
                c += share(b, o, AIR) * 4;
                // Left of somebody at the table is left of them up here too, or nobody knows who is who.
                const seats = names[k]!.x - names[i]!.x,
                    tags = o.x + o.w / 2 - b.x - b.w / 2;
                if (Math.abs(seats) > 12 && seats * tags < 0) c += 60 + Math.abs(tags);
            }
            if (c < cost) [cost, spot] = [c, b];
        }
        return [spot, cost];
    };
    for (const order of [...orders, left]) {
        const at: Box[] = [];
        let sum = 0;
        for (const i of order) {
            const [spot, cost] = put(i, at);
            at[i] = spot;
            sum += cost;
        }
        if (sum < least) [least, best] = [sum, at];
    }
    // Whoever comes first gets the best place. Trying every order is only worth it when that went wrong.
    const all = (rest: number[], at: Box[], sum: number) => {
        if (!rest.length) [least, best] = [sum, at];
        for (const i of rest) {
            const [spot, cost] = put(i, at);
            if (sum + cost >= least) continue;
            const next = [...at];
            next[i] = spot;
            all(
                rest.filter(o => o !== i),
                next,
                sum + cost
            );
        }
    };
    if (least > CROWDED && names.length < 6) all(left, [], 0);
    return best;
}
