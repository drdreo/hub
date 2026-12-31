import { describe, expect, it } from "vitest";
import { HEADS, TAILS } from "../../labs/drumherum/words.ts";
import { placeOf, PLACES, TOUR } from "./index.ts";

const channel = (n: number) =>
    n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4;
const light = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    return 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
};
const contrast = (a: string, b: string) => {
    const [x, y] = [light(a), light(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

describe("where a table plays", () => {
    it("is the same for everybody who knows the table's name", () => {
        expect(placeOf("", "kren-wappler", 0)).toBe(placeOf("", "kren-wappler", 7));
    });
    it("is spread evenly over the tables", () => {
        const n: Record<string, number> = {};
        for (const a of HEADS)
            for (const b of TAILS) {
                const { id } = placeOf("", `${a}-${b}`.toLowerCase(), 0);
                n[id] = (n[id] ?? 0) + 1;
            }
        const fair = (HEADS.length * TAILS.length) / PLACES.length;
        for (const p of PLACES) expect(n[p.id]! / fair, p.id).toBeCloseTo(1, 0.5);
    });
    it("is what somebody picked, if there is such a place", () => {
        for (const p of PLACES) expect(placeOf(p.id, "x", 3)).toBe(p);
        // A newer screen at the same table may know places that this one does not.
        expect(placeOf("moon", "kren-wappler", 0)).toBe(placeOf("", "kren-wappler", 0));
    });
    it("changes every round on tour, and no place comes twice before all had their turn", () => {
        const seen = PLACES.map((_, i) => placeOf(TOUR, "kren-wappler", i + 1).id);
        expect(new Set(seen).size).toBe(PLACES.length);
    });
});

describe.each(PLACES.map(p => [p.id, p] as const))("%s", (id, p) => {
    it("can travel through the server", () => expect(id).toMatch(/^[a-z]{1,16}$/));
    it("has controls that can be read", () => {
        const { page, pale, ink, hot } = p.colours;
        expect(contrast(ink, page)).toBeGreaterThan(4.5);
        expect(contrast(ink, pale)).toBeGreaterThan(4.5);
        expect(contrast(pale, hot)).toBeGreaterThan(4.5);
    });
    it("has a picture for the lobby", () => expect(p.sign).toContain("<svg"));
});
