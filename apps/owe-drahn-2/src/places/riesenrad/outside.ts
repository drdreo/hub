/**
 * The Prater and the city behind it. The ground is bent over a big drum, so that even somebody who looks down steeply
 * sees a horizon. The higher the cabin, the smaller and lower all of it.
 */
import { Group, Matrix4, Mesh, Vector3, type ShaderMaterial } from "three";
import { clamp, fbm, mix, noise, rng, smooth, TAU } from "../kit.ts";
import { air, lit, Painter, type Coat } from "./paint.ts";

/** Radius of the bent ground. */ export const R = 60;
const T = new Matrix4(),
    S = new Vector3(),
    RED = "#b32a1c",
    CREAM = "#f4e6c4",
    BLUE = "#2f6f86",
    GOLD = "#e0a32e",
    LEAF = ["#5f7d2a", "#7d9431", "#93a53a", "#4c6b2a", "#a8ab43"],
    ROOF = ["#a8492f", "#b65a38", "#94402c", "#8a5240", "#7d6a60", "#c06a43"],
    WALL = ["#ecd9ae", "#e3c890", "#f1e5c8", "#d9b98a", "#cfc3a4", "#e8cfa5"];

export interface Outside {
    /** Everything on the ground. */ ground: Group;
    /** Turns the bent ground towards us, by steps / R. */ roll: Group;
    /** Painted at the size it has in the window frame, y = 0 is the horizon. */ sky: Group;
    clouds: Mesh;
    swings: Mesh;
    round: Mesh;
    material: ShaderMaterial;
    /** Tiny cabins on the far side of the wheel, already painted. */ cabin(): Mesh;
}

export async function outside(low: boolean, breathe: () => Promise<void>): Promise<Outside> {
    const r = rng(77),
        p = new Painter(),
        material = air(),
        W = low ? 46 : 120,
        /** Stand at x, a steps away over the bent ground. */
        at = (x: number, a: number, turn = 0, size = 1) => {
            const f = a / R;
            p.m.makeRotationX(-f);
            p.m.setPosition(x, -(1 - Math.cos(f)) * R, -Math.sin(f) * R);
            p.m.multiply(T.makeRotationY(turn)).scale(S.setScalar(size));
            p.haze = 0.42 * smooth(15, 44, a);
        };

    // ---- ground: meadow, gravel, river, streets ----
    const river = (x: number) => 20.5 + Math.sin(x * 0.07 + 0.6) * 1.6,
        cols = low ? 40 : 100,
        from = low ? -26 : -80,
        rows = low ? 80 : 140;
    // Every row in one colour, then flat strips on top. Edges stay sharp however near they come.
    const bend = (x: number, a: number, y: number): [number, number, number] => {
            const f = a / R;
            return [x, Math.cos(f) * (R + y) - R, -Math.sin(f) * (R + y)];
        },
        ribbon = (
            a: (x: number) => number,
            half: (x: number) => number,
            y: number,
            c: string,
            o: Coat = {}
        ) => {
            p.m.identity();
            const step = low ? 1.5 : 1.2;
            for (let x = -W; x < W; x += step) {
                const b = x + step,
                    h0 = half(x),
                    h1 = half(b);
                if (h0 <= 0 && h1 <= 0) continue;
                const cut = Math.max(h0, h1) > 1 ? 2 : 1;
                for (let k = 0; k < cut; k++) {
                    const u = mix(-1, 1, k / cut),
                        v = mix(-1, 1, (k + 1) / cut);
                    p.haze = 0.42 * smooth(15, 44, a(x));
                    p.poly(
                        [
                            bend(x, a(x) + u * Math.max(0, h0), y),
                            bend(b, a(b) + u * Math.max(0, h1), y),
                            bend(b, a(b) + v * Math.max(0, h1), y),
                            bend(x, a(x) + v * Math.max(0, h0), y)
                        ],
                        c,
                        o
                    );
                }
            }
        };
    for (let j = 0; j < rows; j++) {
        const a0 = mix(from, 46, j / rows),
            a1 = mix(from, 46, (j + 1) / rows);
        for (let i = 0; i < cols; i++) {
            const x0 = mix(-W, W, i / cols),
                x1 = mix(-W, W, (i + 1) / cols);
            p.m.identity();
            p.haze = 0.42 * smooth(15, 44, a0);
            p.poly(
                [bend(x0, a0, 0), bend(x1, a0, 0), bend(x1, a1, 0), bend(x0, a1, 0)],
                a0 > 34 ? "#7d9446" : a0 > river((x0 + x1) / 2) ? "#ab987b" : "#7f9640"
            );
        }
    }
    // Where they mowed last.
    for (const [a, s] of low
        ? ([
              [5.6, 1],
              [13.2, 4],
              [-3, 7]
          ] as const)
        : ([
              [5.6, 1],
              [13.2, 4],
              [-3, 7],
              [-9, 11],
              [-15, 2],
              [-22, 5],
              [-31, 9],
              [-41, 3]
          ] as const))
        ribbon(
            x => a + Math.sin(x * 0.16 + s) * 1.3,
            x => 1.7 * fbm(x * 0.13 + s * 9, s) - 0.45,
            0.02,
            "#8fa748"
        );
    ribbon(
        x => 2 + Math.sin(x * 0.3) * 1.2,
        x => 1.55 + Math.sin(x * 0.7) * 0.2,
        0.03,
        "#dcc497"
    );
    ribbon(
        x => 9 + Math.sin(x * 0.22 + 2) * 1.5,
        x => 1.5 + Math.sin(x * 0.6 + 1) * 0.2,
        0.03,
        "#d6bc8c"
    );
    ribbon(river, () => 1.75, 0.03, "#c4b48c");
    ribbon(river, () => 1.5, 0.05, "#7fb9c0", { flat: true, night: [0.1, 0.14, 0.24] });
    ribbon(
        x => river(x) + 0.5,
        x => 0.5 * fbm(x * 0.3, 4) - 0.2,
        0.07,
        "#d5e8da",
        { flat: true, night: [0.2, 0.2, 0.3] }
    );
    await breathe();

    // ---- trees ----
    /** What the sun leaves out: it stands low, so everything throws it far to the right. */
    const shade = (x: number, a: number, w: number, long: number, c = "#c0a87a") => {
        at(x, a);
        const n = 11,
            pts: [number, number, number][] = [];
        for (let i = 0; i < n; i++) {
            const t = (i / n) * TAU,
                q = 0.85 + r() * 0.3;
            pts.push([
                long * 0.5 + Math.cos(t) * (w + long * 0.5) * q,
                0.04,
                -long * 0.12 - Math.sin(t) * w * 0.8 * q
            ]);
        }
        p.poly(pts, c, { flat: true });
    };
    /** Dabs of a broad brush on a dark ball. */
    const dabs = (
        x: number,
        y: number,
        z: number,
        q: number,
        n: number,
        size: number,
        cs: string[]
    ) => {
        for (let i = 0; i < n; i++) {
            const u = r() * 1.7 - 0.7,
                t = r() * TAU,
                k = Math.sqrt(Math.max(0, 1 - u * u)),
                nx = Math.cos(t) * k,
                nz = Math.sin(t) * k,
                s = size * (0.7 + r() * 0.7),
                e = q * (0.95 + r() * 0.13),
                ax = -Math.sin(t) * s,
                az = Math.cos(t) * s,
                h = s * 0.75;
            p.dab(
                [x + nx * e, y + u * e * 0.88, z + nz * e],
                [ax, 0, az],
                [-nx * u * h, k * h, -nz * u * h],
                [nx, u, nz],
                cs[Math.floor(r() * cs.length)]!
            );
        }
    };
    const bush = (x: number, a: number, s: number) => {
        shade(x, a, 0.8 * s, 1.5 * s, a > 15 ? "#5d6f30" : "#7b7f45");
        at(x, a, r() * TAU, s);
        const c = Math.floor(r() * 3),
            n = low ? 34 : 60;
        p.blob(0, 1.2, 0, 0.9, 0.95, "#4d6424", 1);
        dabs(0, 1.2, 0, 0.92, n, 0.24, [LEAF[c]!, LEAF[c + 1]!]);
        p.blob(0.5, 0.8, 0.4, 0.55, 0.9, "#4d6424", 0);
        dabs(0.5, 0.8, 0.4, 0.58, n >> 1, 0.2, [LEAF[c]!, LEAF[c + 2]!]);
    };
    /** A horse chestnut in bloom, near enough to count its leaves. */
    const chestnut = (x: number, a: number, h: number, w: number, leaves: number) => {
        shade(x, a, w * 0.75, h * 0.8);
        at(x, a, r() * TAU);
        p.drum(0, 0, 0, 0.34, 0.24, h * 0.55, 7, ["#8a6f52", "#7a6148"]);
        const lobes = Array.from({ length: 9 }, (_, i) => {
            const t = (i / 9) * TAU * 2.4,
                y = i / 8;
            return {
                x: Math.cos(t) * w * 0.52 * (1 - y * 0.55),
                z: Math.sin(t) * w * 0.52 * (1 - y * 0.55),
                y: h * (0.31 + y * 0.53),
                r: w * mix(0.52, 0.4, y)
            };
        });
        for (const l of lobes) {
            p.blob(l.x, l.y, l.z, l.r * 0.86, 0.84, "#4a6323", 1);
            dabs(l.x, l.y, l.z, l.r * 0.9, low ? 34 : 60, 0.3, [LEAF[0]!, LEAF[1]!, LEAF[3]!]);
        }
        for (let i = 0; i < leaves; i++) {
            const l = lobes[i % 9]!,
                u = r() * 2 - 0.75,
                t = r() * TAU,
                y = clamp(u, -0.75, 1),
                k = Math.sqrt(1 - y * y),
                nx = Math.cos(t) * k,
                nz = Math.sin(t) * k,
                q = l.r * (0.92 + r() * 0.16),
                c = LEAF[Math.floor(r() * r() * 5 + (y > 0.2 ? 1 : 0)) % 5]!,
                cx = l.x + nx * q,
                cy = l.y + y * q * 0.85,
                cz = l.z + nz * q,
                len = 0.38 + r() * 0.22;
            // Tangents of the ball: five fingers spread on it, hanging a little.
            const tx = -Math.sin(t),
                tz = Math.cos(t),
                bx = -nx * y,
                by = k,
                bz = -nz * y,
                spin = r() * TAU;
            for (let f = -2; f <= 2; f++) {
                const e = spin + f * 0.62,
                    L = len * (1 - Math.abs(f) * 0.13),
                    s = Math.sin(e),
                    o = Math.cos(e),
                    dx = tx * s + bx * o,
                    dy = by * o - 0.25,
                    dz = tz * s + bz * o,
                    wx = (tx * o - bx * s) * L * 0.2,
                    wy = -by * s * L * 0.2,
                    wz = (tz * o - bz * s) * L * 0.2;
                p.poly(
                    [
                        [cx, cy, cz],
                        [
                            cx + dx * L * 0.68 + wx,
                            cy + dy * L * 0.68 + wy + 0.03,
                            cz + dz * L * 0.68 + wz
                        ],
                        [cx + dx * L, cy + dy * L, cz + dz * L],
                        [
                            cx + dx * L * 0.68 - wx,
                            cy + dy * L * 0.68 - wy + 0.03,
                            cz + dz * L * 0.68 - wz
                        ]
                    ],
                    c,
                    { thin: 0.75 }
                );
            }
            // Its candles: upright, small blossoms round a stem. Few and big on phones, or they crumble.
            const every = low ? 13 : 5,
                dabs_ = low ? 7 : 11,
                big = low ? 1.9 : 1;
            if (y > 0.15 && i % every === 0)
                for (let b = 0; b < dabs_; b++) {
                    const v = b / (dabs_ - 1),
                        e = b * 2.4,
                        q = 0.12 * big * (1 - v * 0.85),
                        w = 0.1 * big * (1.15 - v * 0.6),
                        sx = Math.sin(e),
                        cz_ = Math.cos(e);
                    p.dab(
                        [cx + sx * q, cy + 0.08 + v * 0.42 * big, cz + cz_ * q],
                        [cz_ * w, 0, -sx * w],
                        [0, w, 0],
                        [sx, 0.4, cz_],
                        b % 4 ? "#fff8ea" : "#f7c9bd"
                    );
                }
        }
    };
    const L = low ? 190 : 420;
    chestnut(-6.4, 0.4, 7.4, 3.3, L);
    await breathe();
    chestnut(6.2, 0.2, 7, 3.2, L);
    await breathe();
    // This one brushes against the window. It is the first to fall behind.
    chestnut(6.9, -2.4, 8.2, 3.2, L * 1.3);
    await breathe();
    chestnut(-1.8, 3.6, 9, 3.3, L);
    await breathe();
    chestnut(2.7, 5.2, 8.6, 3.1, L * 0.7);
    chestnut(-12.4, 1.5, 7.2, 3.3, L * 0.7);
    await breathe();
    chestnut(12.6, 1.5, 7.6, 3.4, L * 0.7);
    if (!low) {
        await breathe();
        for (const [x, a] of [
            [-14, -8],
            [-19, 3],
            [15, -7],
            [20, 3],
            [-13, -15]
        ] as const)
            chestnut(x, a, 6.5 + r() * 1.5, 3, 260);
    }
    await breathe();

    // ---- the legs the wheel stands on, and its axle ----
    {
        const iron = "#b8402b",
            deep = "#8e3022",
            top = 30,
            sheen: Coat = { thin: 0.55 };
        at(0, -4.3);
        for (const side of [-1, 1]) {
            const mid = (y: number) => side * 4.7 * (1 - y / top),
                w = (y: number) => mix(0.5, 0.24, y / top),
                step = 1.15;
            for (let y = 0, i = 0; y < top - 1; y += step, i++) {
                const z = y + step,
                    a = mid(y) - w(y),
                    b = mid(y) + w(y),
                    c = mid(z) - w(z),
                    d = mid(z) + w(z);
                p.bar([a, y, 0], [c, z, 0], 0.2, iron, sheen);
                p.bar([b, y, 0], [d, z, 0], 0.2, iron, sheen);
                p.bar(i % 2 ? [a, y, 0] : [b, y, 0], i % 2 ? [d, z, 0] : [c, z, 0], 0.11, deep, sheen);
                p.bar([a, y, 0], [b, y, 0], 0.12, deep, sheen);
                // Plates and rivets, as far up as anybody can see them.
                if (y < 12)
                    for (const x of [a, b]) {
                        p.box(x, y - 0.2, 0.12, 0.38, 0.4, 0.04, iron, iron, sheen);
                        for (const [u, v] of [
                            [-0.1, -0.1],
                            [0.1, -0.1],
                            [-0.1, 0.1],
                            [0.1, 0.1]
                        ] as const)
                            p.poly(
                                [
                                    [x + u - 0.045, y + v, 0.16],
                                    [x + u, y + v - 0.045, 0.16],
                                    [x + u + 0.045, y + v, 0.16],
                                    [x + u, y + v + 0.045, 0.16]
                                ],
                                "#eba48e",
                                { thin: 1 }
                            );
                    }
            }
            p.box(side * 4.7, 0, 0, 1.7, 0.5, 1.4, "#cbbd9f");
        }
        for (const z of [-0.5, 0.5]) {
            p.blob(0, top - 0.6, z, 1, 1, deep, 1, sheen);
            p.blob(0, top - 0.6, z * 1.8, 0.4, 1, GOLD, 1, sheen);
        }
    }
    await breathe();

    // ---- the fair ----
    const booth = (x: number, a: number, turn: number, w: number, c: string) => {
        shade(x + w * 0.3, a, 1.1, w * 0.4 + 1.8);
        at(x, a, turn);
        p.box(0, 0, 0, w, 1.5, 1.4, CREAM, "#8c7a62");
        p.box(0, 0, 0.72, w, 0.7, 0.08, c);
        p.poly(
            [
                [-w * 0.44, 0.75, 0.75],
                [w * 0.44, 0.75, 0.75],
                [w * 0.44, 1.35, 0.75],
                [-w * 0.44, 1.35, 0.75]
            ],
            "#4a3324",
            { night: lit(1) }
        );
        const n = Math.round(w / 0.32);
        for (let i = 0; i < n; i++) {
            const x0 = -w / 2 - 0.1 + ((w + 0.2) * i) / n,
                x1 = -w / 2 - 0.1 + ((w + 0.2) * (i + 1)) / n,
                k = i % 2 ? CREAM : c,
                o: Coat = { thin: 0.5 };
            p.poly(
                [
                    [x0, 1.45, 1.25],
                    [x1, 1.45, 1.25],
                    [x1, 2.15, 0],
                    [x0, 2.15, 0]
                ],
                k,
                o
            );
            p.poly(
                [
                    [x1, 1.5, -0.95],
                    [x0, 1.5, -0.95],
                    [x0, 2.15, 0],
                    [x1, 2.15, 0]
                ],
                k,
                o
            );
            p.poly(
                [
                    [x0, 1.45, 1.25],
                    [(x0 + x1) / 2, 1.2, 1.27],
                    [x1, 1.45, 1.25]
                ],
                k,
                o
            );
            p.bulb((x0 + x1) / 2, 1.5, 1.3, 0.055);
        }
    };
    booth(-4.2, -0.6, 0.25, 3.2, RED);
    booth(1.1, 0.6, -0.12, 3.4, BLUE);
    booth(5.6, 3.6, -0.5, 3, RED);
    booth(-8.3, 4.4, 0.6, 3, GOLD);
    booth(-3.5, 7.8, 0.2, 2.8, BLUE);
    booth(9.5, 6.5, -0.7, 3, GOLD);
    booth(0.4, 11.4, 0, 3, RED);
    booth(-11.5, 8, 0.8, 3, RED);
    booth(13, 10, -0.7, 3, BLUE);
    if (!low)
        for (let i = 0; i < 14; i++)
            booth(
                (i % 2 ? 1 : -1) * (16 + r() * 26),
                -3 + r() * 15,
                r() - 0.5,
                3,
                [RED, BLUE, GOLD][i % 3]!
            );
    // People, none of them in a hurry.
    for (let i = 0; i < (low ? 46 : 110); i++) {
        const x = (r() * 2 - 1) * (low ? 13 : 30),
            a =
                (i % 2 ? 2 + Math.sin(x * 0.3) * 1.2 : 9 + Math.sin(x * 0.22 + 2) * 1.5) +
                (r() - 0.5) * 2.6;
        shade(x, a, 0.14, 0.8);
        at(x, a, r() * TAU);
        p.drum(0, 0, 0, 0.19, 0.13, 0.62, 5, [[RED, BLUE, CREAM, GOLD, "#4d3b5a", "#33413f"][i % 6]!]);
        p.blob(0, 0.75, 0, 0.12, 1.1, i % 7 ? "#dba97e" : "#efe3c6", 0);
    }
    // Strings of lamps from tree to tree.
    for (const [x0, a0, x1, a1] of [
        [-6, 2.5, 1, 3.2],
        [1, 3.2, 7, 2],
        [-9, 7, -2, 9.6],
        [-2, 9.6, 6, 8.6],
        [6, 8.6, 13, 6]
    ] as const)
        for (let i = 0; i <= 12; i++) {
            const k = i / 12;
            at(mix(x0, x1, k), mix(a0, a1, k));
            p.bulb(
                0,
                3 - Math.sin(k * Math.PI) * 0.55,
                0,
                0.06,
                i % 3 ? [3, 1.8, 0.65] : [3, 0.5, 0.22]
            );
        }
    // Wooden coaster: white trestles with a red rail.
    {
        const y = (x: number) => 2.1 + Math.sin(x * 0.42 + 1) * 1.35 + Math.sin(x * 0.19) * 0.7,
            from = low ? -15 : -30,
            to = low ? 15 : 30;
        for (const [a, off] of [
            [13.2, 0],
            [15, 3.6]
        ] as const)
            for (let x = from, i = 0; x < to; x += 0.8, i++) {
                at(0, a);
                const h0 = y(x + off),
                    h1 = y(x + 0.8 + off);
                p.bar([x, h0, 0], [x + 0.8, h1, 0], low ? 0.2 : 0.16, RED);
                p.bulb(x, h0 + 0.16, 0, 0.06);
                // Thinner than a pixel they would only flicker, so phones get few and stout ones.
                if (low && i % 3) continue;
                const far = low ? 2.4 : 0.8,
                    h2 = y(x + far + off),
                    k = low ? 2 : 1;
                p.bar([x, 0, 0], [x, h0, 0], 0.07 * k, "#e4d8bc");
                p.bar([x, h0 * 0.1, 0], [x + far, h2 * 0.86, 0], 0.055 * k, "#e4d8bc");
                if (!low && h0 > 1.8)
                    p.bar([x, h0 * 0.52, 0], [x + far, h2 * 0.52, 0], 0.05, "#e4d8bc");
            }
    }
    await breathe();
    // The green Prater up to the water.
    const wood = low ? 90 : 260;
    for (let i = 0; i < wood; i++) {
        const x = (r() * 2 - 1) * (W - 4),
            a = 15.8 + r() * 2.7;
        bush(x, a, 0.75 + r() * 0.5);
    }
    for (let i = 0; i < (low ? 16 : 70); i++) {
        const far = Math.abs((r() * 2 - 1) * W);
        bush(
            (i % 2 ? 1 : -1) * Math.max(low ? 9 : 14, far),
            r() * 14 - (low ? 0 : 12),
            0.9 + r() * 0.7
        );
    }
    await breathe();

    // ---- the city ----
    const house = (x: number, a: number, w: number, h: number, d: number, ridge: boolean) => {
        at(x, a, (r() - 0.5) * 0.16);
        const wall = WALL[Math.floor(r() * WALL.length)]!,
            roof = ROOF[Math.floor(r() * ROOF.length)]!,
            t = h + (ridge ? w : d) * 0.34;
        p.box(0, 0, 0, w, h, d, wall, roof);
        const a0 = w / 2 + 0.04,
            b0 = d / 2 + 0.04;
        if (ridge) {
            p.poly(
                [
                    [-a0, h, b0],
                    [0, t, b0],
                    [0, t, -b0],
                    [-a0, h, -b0]
                ],
                roof
            );
            p.poly(
                [
                    [a0, h, b0],
                    [a0, h, -b0],
                    [0, t, -b0],
                    [0, t, b0]
                ],
                roof
            );
            p.poly(
                [
                    [-a0, h, b0],
                    [a0, h, b0],
                    [0, t, b0]
                ],
                wall
            );
        } else {
            p.poly(
                [
                    [-a0, h, b0],
                    [a0, h, b0],
                    [a0, t, 0],
                    [-a0, t, 0]
                ],
                roof
            );
            p.poly(
                [
                    [a0, h, -b0],
                    [-a0, h, -b0],
                    [-a0, t, 0],
                    [a0, t, 0]
                ],
                roof
            );
            p.poly(
                [
                    [-a0, h, -b0],
                    [-a0, h, b0],
                    [-a0, t, 0]
                ],
                wall
            );
        }
        const n = Math.max(1, Math.round(w / 0.42)),
            f = Math.max(1, Math.round(h / 0.5));
        for (let i = 0; i < n; i++)
            for (let j = 0; j < f; j++) {
                const cx = ((i + 0.5) / n - 0.5) * w,
                    y = ((j + 0.3) / f) * h;
                p.poly(
                    [
                        [cx - 0.08, y, d / 2 + 0.01],
                        [cx + 0.08, y, d / 2 + 0.01],
                        [cx + 0.08, y + 0.22, d / 2 + 0.01],
                        [cx - 0.08, y + 0.22, d / 2 + 0.01]
                    ],
                    "#6d6a66",
                    { night: r() < 0.45 ? lit(0.55 + r() * 0.5) : [0.02, 0.03, 0.06] }
                );
            }
    };
    let cell = 0;
    for (let a = 23.4; a < 35; a += 1.75) {
        for (let x = -W; x < W;) {
            const w = 1 + r() * 1.1,
                street = noise(x * 0.23 + 7, a * 0.3) > 0.76;
            if (!street && a > river(x) + 2.4)
                house(x + w / 2, a, w, 0.9 + r() * 0.9 + (r() < 0.06 ? 0.7 : 0), 1.15, r() < 0.45);
            x += w + (street ? 0.5 : 0.06);
        }
        if (cell++ % 2) await breathe();
    }
    const windows = (y: number, n: number, rr: number) => {
        for (let i = 0; i < n; i++) {
            const t = (i / n) * TAU;
            p.box(Math.sin(t) * rr, y, Math.cos(t) * rr, 0.07, 0.3, 0.07, "#6a5f55", undefined, {
                night: lit(0.8)
            });
        }
    };
    // The one with the tall spire and the patterned roof.
    const cathedral = (x: number, a: number, s: number) => {
        at(x, a, 0.35, s);
        p.haze = 0.04;
        p.box(0.9, 0, 0, 3, 1.5, 1.3, "#7d6a58");
        const tiles = ["#a08a4c", "#4f5a4c", "#8f8262", "#4f5a4c"];
        for (let i = 0; i < 12; i++) {
            const x0 = -0.6 + i * 0.25;
            p.poly(
                [
                    [x0, 1.5, 0.7],
                    [x0 + 0.25, 1.5, 0.7],
                    [x0 + 0.25, 2.7, 0],
                    [x0, 2.7, 0]
                ],
                tiles[i % 4]!
            );
            p.poly(
                [
                    [x0 + 0.25, 1.5, -0.7],
                    [x0, 1.5, -0.7],
                    [x0, 2.7, 0],
                    [x0 + 0.25, 2.7, 0]
                ],
                tiles[(i + 1) % 4]!
            );
        }
        p.box(-0.5, 0, 0.75, 0.86, 2.6, 0.86, "#6d5c4e");
        p.box(-0.5, 2.6, 0.75, 0.66, 1, 0.66, "#7d6a58");
        for (const [i, j] of [
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1]
        ] as const) {
            p.drum(-0.5 + i * 0.38, 2.5, 0.75 + j * 0.38, 0.09, 0, 0.8, 4, ["#5b4c42"]);
            p.drum(-0.5 + i * 0.28, 3.5, 0.75 + j * 0.28, 0.07, 0, 0.7, 4, ["#5b4c42"]);
        }
        p.drum(-0.5, 3.6, 0.75, 0.36, 0, 2.9, 8, ["#5a4b42", "#4b3e38"]);
        p.bar([-0.5, 6.4, 0.75], [-0.5, 6.9, 0.75], 0.05, GOLD);
        for (const y of [0.9, 1.8, 2.8])
            p.box(-0.5, y, 1.2 - (y > 2 ? 0.1 : 0), 0.2, 0.5, 0.04, "#5d5346", undefined, {
                night: lit(1)
            });
    };
    // Two columns and a green dome.
    const dome = (x: number, a: number, s: number) => {
        at(x, a, -0.2, s);
        p.box(0, 0, 0, 2.6, 1, 1.2, "#efe2c2", "#6f8f7d");
        p.drum(0, 1, 0, 0.75, 0.75, 0.7, 12, ["#efe2c2", "#ddcba2"]);
        windows(1.2, 8, 0.74);
        for (let i = 0; i < 5; i++) {
            const y0 = Math.sin((i / 5) * 1.45),
                y1 = Math.sin(((i + 1) / 5) * 1.45);
            p.drum(
                0,
                1.7 + y0 * 0.95,
                0,
                0.8 * Math.cos((i / 5) * 1.45),
                0.8 * Math.cos(((i + 1) / 5) * 1.45),
                (y1 - y0) * 0.95,
                12,
                ["#6fa18b", "#7fb09a"]
            );
        }
        p.drum(0, 2.6, 0, 0.16, 0.14, 0.35, 6, ["#efe2c2"]);
        p.drum(0, 2.95, 0, 0.18, 0, 0.4, 6, ["#6fa18b"]);
        for (const i of [-1, 1]) {
            p.drum(i * 1.05, 0, 0.85, 0.17, 0.15, 2, 8, ["#e9d8b2", "#dcc698"]);
            p.drum(i * 1.05, 2, 0.85, 0.2, 0, 0.45, 8, ["#6fa18b"]);
        }
    };
    const spire = (x: number, a: number, h: number, c: string) => {
        at(x, a, r());
        p.box(0, 0, 0, 0.6, h * 0.6, 0.6, WALL[2]!);
        p.drum(0, h * 0.6, 0, 0.42, 0.1, h * 0.12, 8, [c]);
        p.drum(0, h * 0.72, 0, 0.13, 0.17, h * 0.05, 8, [c]);
        p.drum(0, h * 0.77, 0, 0.17, 0, h * 0.3, 8, [c]);
        p.box(0, h * 0.4, 0.3, 0.16, 0.3, 0.04, "#5d5346", undefined, { night: lit(1) });
    };
    // On phones it stands between the two tags, big enough to be known by its outline.
    cathedral(low ? 3.7 : 1.6, 27.6, low ? 1.75 : 1.5);
    dome(-9.5, 27.6, 1.15);
    spire(-4.2, 26.2, 3.4, "#6fa18b");
    spire(8.2, 27.4, 3.8, "#6fa18b");
    spire(-14, 30.5, 4, "#a8492f");
    spire(13, 31, 4.2, "#6fa18b");
    spire(5.4, 32.6, 3.6, "#a8492f");
    if (!low) {
        dome(24, 29, 1.2);
        for (let i = 0; i < 9; i++)
            spire((i - 4.4) * 21 + r() * 9, 26 + r() * 7, 3.4 + r(), i % 2 ? "#6fa18b" : "#a8492f");
    }
    // Bridges.
    for (const x of low ? [-7, 6] : [-7, 6, -38, 34, 70, -80]) {
        const a = river(x);
        at(x, a);
        p.box(0, 0.42, 0, 0.7, 0.12, 4.4, "#7d8f86", "#c9b48c");
        for (const s of [-0.36, 0.36]) {
            p.bar([s, 0.5, 2], [s, 1.35, 0], 0.09, "#5f7d72");
            p.bar([s, 1.35, 0], [s, 0.5, -2], 0.09, "#5f7d72");
        }
        for (let i = -2; i <= 2; i++) p.bulb(-0.4, 0.85, i * 0.9, 0.06);
    }
    await breathe();

    // ---- the hills behind the city ----
    for (const [a, h, c, seed, step] of [
        [36, 1.5, "#7f9a4c", 3, 2.2],
        [39.5, 2.6, "#5f8455", 11, 3.2],
        [44, 4.6, "#547d72", 23, 4]
    ] as const) {
        at(0, a);
        const y = (x: number) => h * (0.45 + 0.75 * fbm(x * 0.045 + seed, seed * 1.7));
        for (let x = -W - 20; x < W + 20; x += step) {
            const m = step / 2;
            p.poly(
                [
                    [x, -3, 0],
                    [x + step, -3, 0],
                    [x + step, y(x + step), -1.6],
                    [x + m, y(x + m), -1.6],
                    [x, y(x), -1.6]
                ],
                c
            );
            // Vineyards: combed strips towards the town.
            if (a < 38 && noise(x * 0.4, 5) > 0.35)
                for (let i = 0; i < 4; i++) {
                    const u = x + (i / 4) * step,
                        k = y(u);
                    p.poly(
                        [
                            [u, k * 0.1, -0.7],
                            [u + 0.22, k * 0.1, -0.7],
                            [u + 0.36, k * 0.8, -1.3],
                            [u + 0.14, k * 0.8, -1.3]
                        ],
                        "#b6b554"
                    );
                }
        }
        if (a > 38 && a < 42)
            for (const x of [-3.6, 4.8]) {
                p.box(x, y(x) - 0.2, -1.4, 0.7, 0.6, 0.4, CREAM, "#a8492f", { night: lit(0.7) });
                p.box(x + 0.4, y(x) - 0.2, -1.4, 0.22, 1.1, 0.22, CREAM, "#6fa18b");
                p.drum(x + 0.4, y(x) + 0.9, -1.4, 0.17, 0, 0.4, 4, ["#6fa18b"]);
            }
    }
    const ground = new Group(),
        roll = new Group(),
        world = new Mesh(p.mesh(), material);
    roll.position.y = -R;
    world.position.y = R;
    ground.add(roll.add(world));
    await breathe();

    // ---- what turns down there ----
    p.haze = 0.05;
    p.m.identity();
    p.drum(0, 0, 0, 0.35, 0.28, 4.3, 8, [CREAM, RED]);
    p.drum(0, 3.5, 0, 0.3, 2, 0.6, 16, [RED, CREAM]);
    p.drum(0, 4.1, 0, 2, 2, 0.28, 16, [GOLD, CREAM]);
    p.drum(0, 4.38, 0, 2, 0, 0.9, 16, [RED, CREAM]);
    p.drum(0, 5.2, 0, 0.1, 0, 0.6, 5, [GOLD]);
    for (let i = 0; i < 16; i++) {
        const t = (i / 16) * TAU,
            s = Math.sin(t),
            c = Math.cos(t),
            q: [number, number, number] = [s * 3.1, 1.5, c * 3.1];
        p.bulb(s * 2.05, 4.25, c * 2.05, 0.09);
        p.bar([s * 1.9, 4.1, c * 1.9], q, 0.035, "#5b5148");
        // Somebody sits in most of them, legs out.
        p.box(q[0], q[1] - 0.12, q[2], 0.3, 0.1, 0.3, "#5b4030");
        if (i % 5) {
            p.box(q[0], q[1], q[2], 0.24, 0.4, 0.2, [RED, BLUE, "#e8dcc0", GOLD, "#486a3a"][i % 5]!);
            p.blob(q[0], q[1] + 0.52, q[2], 0.13, 1, "#d9a679", 0);
        }
    }
    const swings = new Mesh(p.mesh(), material);
    p.haze = 0.03;
    p.drum(0, 0, 0, 2.2, 2.2, 0.3, 16, [GOLD, RED]);
    p.drum(0, 0.3, 0, 0.7, 0.7, 2, 8, [CREAM, "#e7c27a"]);
    for (let i = 0; i < 8; i++) {
        const t = (i / 8) * TAU,
            x = Math.sin(t) * 1.75,
            z = Math.cos(t) * 1.75;
        p.bar([x, 0.3, z], [x, 2.3, z], 0.06, GOLD);
        p.box(x, 0.75, z, 0.3, 0.4, 0.55, i % 2 ? CREAM : "#4d3a2c");
        p.blob(
            x + Math.cos(t) * 0.3,
            1.25,
            z - Math.sin(t) * 0.3,
            0.17,
            1.2,
            i % 2 ? CREAM : "#4d3a2c",
            0
        );
    }
    p.drum(0, 2.25, 0, 2.4, 2.4, 0.3, 16, [CREAM, BLUE]);
    p.drum(0, 2.55, 0, 2.4, 0, 1.3, 16, [BLUE, CREAM]);
    p.drum(0, 3.8, 0, 0.08, 0, 0.5, 5, [GOLD]);
    for (let i = 0; i < 16; i++)
        p.bulb(
            Math.sin((i / 16) * TAU) * 2.45,
            2.4,
            Math.cos((i / 16) * TAU) * 2.45,
            0.09,
            i % 2 ? [3, 0.6, 0.3] : [3.2, 1.9, 0.7]
        );
    const round = new Mesh(p.mesh(), material);
    for (const [m, x, a] of [
        [swings, 4.9, 9.6],
        [round, -7.2, 10.4]
    ] as const) {
        const f = a / R,
            g = new Group();
        g.position.set(x, Math.cos(f) * R, -Math.sin(f) * R);
        g.rotation.x = -f;
        g.add(m);
        roll.add(g);
    }

    // ---- sky: flat colours with a brushed edge, like a poster ----
    p.haze = 0;
    p.m.identity();
    const sky = new Group(),
        bands: [number, string, [number, number, number]][] = [
            [-9, "#ffb865", [0.62, 0.2, 0.07]],
            [0.34, "#ffce80", [0.5, 0.17, 0.09]],
            [0.66, "#fbe3a6", [0.27, 0.13, 0.13]],
            [1, "#c3e2cd", [0.12, 0.1, 0.17]],
            [1.4, "#7fcad0", [0.06, 0.08, 0.17]],
            [2, "#48aac4", [0.035, 0.055, 0.14]],
            [3.1, "#2c8fb3", [0.02, 0.035, 0.1]]
        ];
    bands.forEach(([y, c, night], b) => {
        const n = 34,
            wide = 26,
            z = b * 0.05,
            up = (i: number, k: number, lift: number) =>
                k < 0 ? lift : lift + (fbm(i * 0.21 + k * 13, k * 3.1) - 0.5) * 0.24 * (0.6 + k * 0.3);
        for (let i = 0; i < n; i++) {
            const x0 = mix(-wide, wide, i / n),
                x1 = mix(-wide, wide, (i + 1) / n);
            p.poly(
                [
                    [x0, up(i, b - 1, y), z],
                    [x1, up(i + 1, b - 1, y), z],
                    [x1, 24, z],
                    [x0, 24, z]
                ],
                c,
                { flat: true, night }
            );
        }
    });
    sky.add(new Mesh(p.mesh(), material));
    // Clouds with a flat belly, lit from the left.
    const cloud = (x: number, y: number, s: number, seed: number) => {
        const q = rng(seed),
            n = 7,
            puffs = Array.from({ length: n }, (_, i) => {
                const k = i / (n - 1),
                    e = Math.sin(k * Math.PI);
                return {
                    x: (k - 0.5) * 3.4,
                    r: (0.2 + e * 0.34) * (0.75 + q() * 0.5),
                    y: e * 0.18 * q()
                };
            });
        for (const [dx, dy, k, c, night, z] of [
            [0, 0, 1, "#e6b98c", [0.2, 0.09, 0.1], 0.4],
            [-0.05, 0.05, 0.93, "#f8dfb4", [0.3, 0.13, 0.11], 0.45],
            [-0.12, 0.12, 0.76, "#fff6df", [0.42, 0.18, 0.12], 0.5]
        ] as const)
            for (const u of puffs) {
                const pts: [number, number, number][] = [];
                for (let i = 0; i <= 14; i++) {
                    const t = -0.25 + (i / 14) * (Math.PI + 0.5),
                        rr = u.r * k;
                    pts.push([
                        x + s * (u.x * (1 - (1 - k) * 0.4) + dx + Math.cos(t) * rr),
                        y + s * Math.max(dy * 1.4, u.y + dy + Math.sin(t) * rr),
                        z
                    ]);
                }
                p.poly(pts, c, { flat: true, night: [...night] });
            }
        // A thin bank under it.
        p.poly(
            [
                [x - 2.1 * s, y - 0.02 * s, 0.38],
                [x + 2 * s, y - 0.02 * s, 0.38],
                [x + 1.5 * s, y + 0.09 * s, 0.38],
                [x - 1.6 * s, y + 0.09 * s, 0.38]
            ],
            "#e6b98c",
            { flat: true, night: [0.2, 0.09, 0.1] }
        );
    };
    for (let i = -1; i <= 1; i++) {
        const o = i * 21;
        cloud(o - 3.6, 1.7, 0.62, 5);
        cloud(o + 2.2, 2.7, 0.8, 9);
        cloud(o + 6.4, 1.35, 0.5, 14);
        cloud(o - 7.4, 3.6, 0.95, 21);
        cloud(o + 0.2, 4.9, 0.7, 33);
        cloud(o + 9.8, 4.2, 0.85, 41);
    }
    const clouds = new Mesh(p.mesh(), material);
    sky.add(clouds);
    for (const m of [...sky.children, world, swings, round]) m.frustumCulled = false;
    await breathe();

    const cabin = () => {
        p.m.identity();
        p.haze = 0.08;
        // Turned to us, so away from the sun: the meadow throws some light back up.
        const bright: Coat = { thin: 1 };
        p.box(0, -0.95, 0, 3, 0.75, 1.5, "#c9321f", "#c9321f", bright);
        p.box(0, -0.2, 0, 3, 0.1, 1.56, CREAM, CREAM, bright);
        p.box(0, -0.1, -0.1, 2.8, 0.85, 1.2, "#5d6f6c", undefined, { night: lit(0.9) });
        for (let i = 0; i <= 4; i++)
            p.box(-1.44 + i * 0.72, -0.1, 0.62, 0.13, 0.85, 0.24, CREAM, CREAM, bright);
        p.box(0, 0.75, 0, 3.1, 0.14, 1.66, CREAM, CREAM, bright);
        for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI,
                b = ((i + 1) / 6) * Math.PI,
                q = (t: number, z: number): [number, number, number] => [
                    -Math.cos(t) * 1.6,
                    0.89 + Math.sin(t) * 0.42,
                    z
                ];
            p.poly([q(b, 0.85), q(a, 0.85), q(a, -0.85), q(b, -0.85)], "#b23424", bright);
            p.poly([q(a, 0.85), [0, 0.89, 0.85], q(b, 0.85)], CREAM, bright);
        }
        p.box(0, 1.25, 0, 0.24, 0.7, 0.24, "#8a4a3c");
        for (const q of [-1, 1]) p.bar([q * 0.1, 1.8, 0], [q * 2.6, 16, 0], 0.12, "#8a4a3c");
        p.bar([-0.5, 1.9, 0], [0.5, 1.9, 0], 0.3, "#8a4a3c");
        // Heads behind the glass, one of them in a hat.
        [-1.08, -0.36, 0.36, 1.08].forEach((x, i) => {
            if (i === 2) return;
            p.box(x, -0.12, 0.56, 0.34, 0.26, 0.1, [BLUE, "#e8dcc0", "", "#486a3a"][i]!);
            p.blob(x, 0.28, 0.58, 0.16, 1.1, "#dba97e", 1);
            if (i !== 1) return;
            p.box(x, 0.4, 0.58, 0.36, 0.05, 0.2, "#3a2d22");
            p.box(x, 0.45, 0.58, 0.22, 0.14, 0.16, "#3a2d22");
        });
        const m = new Mesh(p.mesh(), material);
        m.frustumCulled = false;
        return m;
    };
    return { ground, roll, sky, clouds, swings, round, material, cabin };
}
