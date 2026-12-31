import { describe, expect, it } from "vitest";
import { ARC, arrange, degrees, outside, type Box, type Name } from "./seats.ts";

describe("seats on a phone", () => {
    it.each([true, false])("keep the turn order, all apart (short: %s)", short => {
        for (let n = 2; n <= 30; n++) {
            const all = Array.from({ length: n - 1 }, (_, i) => degrees(i + 1, n, short));
            for (const [i, d] of all.entries()) {
                if (i) expect(d - all[i - 1]!, `${n} players, seat ${i + 1}`).toBeGreaterThan(9);
                expect(Math.abs(d)).toBeLessThan(n > ARC ? 180 : 91);
            }
        }
    });
    it("leave the place under the count empty on a short one", () => {
        for (let n = 5; n <= 30; n++)
            for (let i = 1; i < n; i++) {
                const d = degrees(i, n, true);
                expect(d <= -44 || d >= -14, `${n} players, seat ${i} at ${d}`).toBe(true);
            }
    });
});

const hits = (a: Box, b: Box) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
describe("names", () => {
    // Six people with the longest names there are, at 360x640. The count is top left, the way out top right.
    const count = { x: 6, y: 6, w: 128, h: 130 },
        out = { x: 260, y: 8, w: 92, h: 44 },
        names: Name[] = [22, 140, 219, 290, 338].map((x, i) => ({
            x,
            y: [206, 116, 116, 148, 206][i]!,
            w: i ? 110 : 132,
            h: i ? 46 : 58,
            first: !i
        }));
    const at = arrange(names, 360, [count, out], []);
    it("never cover each other, the count or the way out", () => {
        const all = [...at, count, out];
        for (const [i, a] of all.entries())
            for (const b of all.slice(i + 1)) expect(hits(a, b), JSON.stringify([a, b])).toBe(false);
    });
    it("never stand on a number", () => {
        const ring = { x: 180, y: 278, a: 137, b: 97 };
        for (const b of arrange(names, 360, [count, out], [], ring))
            expect(outside(b, ring), JSON.stringify(b)).toBeGreaterThanOrEqual(1);
    });
    it("stay on the screen", () => {
        for (const b of at) {
            expect(b.x).toBeGreaterThanOrEqual(5);
            expect(b.x + b.w).toBeLessThanOrEqual(355);
        }
    });
    it("stay where they are when nothing is in the way", () =>
        expect(arrange([{ x: 180, y: 200, w: 100, h: 40 }], 360, [], [])).toEqual([
            { x: 130, y: 160, w: 100, h: 40 }
        ]));
});
