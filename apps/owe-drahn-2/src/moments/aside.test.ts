import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { aside, gap, hull, shadowOf, type Project } from "./aside.ts";

/** A phone's camera, `down` degrees above the table and leaning towards `lean`. */
const camera = (down: number, dist: number, lean = new Vector3()): Project => {
    const c = new PerspectiveCamera(34, 375 / 440, 0.1, 100),
        a = (down * Math.PI) / 180;
    c.position.set(lean.x, Math.sin(a) * dist, Math.cos(a) * dist + lean.z);
    c.lookAt(lean);
    c.updateMatrixWorld();
    return (x, y, z) => {
        const v = new Vector3(x, y, z).project(c);
        return { x: ((v.x + 1) / 2) * 375, y: ((1 - v.y) / 2) * 440 };
    };
};
const box = (x: number, y: number, s = 10) => [
    { x, y },
    { x: x + s, y },
    { x: x + s, y: y + s },
    { x, y: y + s }
];

describe("the cup steps aside", () => {
    it("measures the air between two outlines", () => {
        expect(gap(box(0, 0), box(14, 0))).toBeCloseTo(4);
        expect(gap(box(0, 0), box(7, 2))).toBeCloseTo(-3);
        expect(hull([...box(0, 0), { x: 5, y: 5 }])).toHaveLength(4);
    });
    it("never hides the die, wherever it lies and however low the camera is", () => {
        for (const down of [36, 44, 54, 62])
            for (let r = 0; r <= 1.8; r += 0.6)
                for (let a = 0; a < 6.28; a += 0.52) {
                    const die = { x: Math.cos(a) * r, z: Math.sin(a) * r },
                        views = [
                            camera(down, 22),
                            camera(down, 15, new Vector3(die.x * 0.6, 0, die.z * 0.6))
                        ],
                        at = aside({ die, views, reach: 2.25, r: 1.32, low: 0, high: 2.15 });
                    for (const v of views)
                        expect(
                            gap(shadowOf(v, at, 1.32, 0, 2.15), shadowOf(v, die, 0.62, 0, 0.9)),
                            `${down}° ${JSON.stringify(die)} ${JSON.stringify(at)}`
                        ).toBeGreaterThan(4);
                    expect(Math.hypot(at.x, at.z)).toBeLessThan(3.51);
                }
    });
});
