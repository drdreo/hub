/** Everything made of wood, brass, tile, glass and wool. Sorted by material, so the whole room is a handful of draw calls. */
import {
    BoxGeometry,
    BufferAttribute,
    CapsuleGeometry,
    CatmullRomCurve3,
    CircleGeometry,
    CylinderGeometry,
    PlaneGeometry,
    SphereGeometry,
    TorusGeometry,
    TubeGeometry,
    Vector3,
    type BufferGeometry
} from "three";
import { boxUv, cyl, lathe, merge, mix, paint, put, rng, smooth } from "../kit.ts";
import { AT, WALL, WIN, BARS } from "./prints.ts";

export const FLOOR = -2.7;
type P3 = [number, number, number];

/** A tube that gets thicker and thinner: bodies and angry tails. */
const sausage = (pts: P3[], radii: number[], seg: number, sides: number) => {
    const curve = new CatmullRomCurve3(pts.map(p => new Vector3(...p))),
        g = new TubeGeometry(curve, seg, 1, sides),
        p = g.getAttribute("position"),
        c = new Vector3(),
        v = new Vector3();
    for (let i = 0; i <= seg; i++) {
        curve.getPointAt(i / seg, c);
        const at = (i / seg) * (radii.length - 1),
            k = Math.min(radii.length - 2, Math.floor(at)),
            // Round off both ends.
            end = Math.sqrt(1 - Math.max(0, 1 - Math.min(i, seg - i) / 2.5) ** 2),
            r = mix(radii[k]!, radii[k + 1]!, at - k) * Math.max(0.02, end);
        for (let j = 0; j <= sides; j++) {
            const n = i * (sides + 1) + j;
            v.fromBufferAttribute(p, n).sub(c).multiplyScalar(r).add(c);
            p.setXYZ(n, v.x, v.y, v.z);
        }
    }
    g.computeVertexNormals();
    return g;
};

const tube = (pts: P3[], r: number, seg: number, sides = 6, closed = false) =>
    new TubeGeometry(
        new CatmullRomCurve3(
            pts.map(p => new Vector3(...p)),
            closed
        ),
        seg,
        r,
        sides,
        closed
    );
/** Bentwood. The seat is at y = 0, whoever sits there looks to +Z. */
export function chair(fine: boolean) {
    const n = fine ? 1 : 0,
        S = fine ? 8 : 5,
        leg = FLOOR + 0.8,
        dark = "#3a1a0c",
        rim = "#54270f";
    const seat = [
        paint(new TorusGeometry(0.66, 0.075, S, fine ? 28 : 18), rim)
            .rotateX(Math.PI / 2)
            .translate(0, -0.08, 0),
        // Woven cane, sat through once and mended.
        paint(new CircleGeometry(0.64, fine ? 28 : 18), "#7d5628")
            .rotateX(-Math.PI / 2)
            .translate(0, -0.05, 0),
        paint(new TorusGeometry(0.5, 0.035, S, fine ? 22 : 12), dark)
            .rotateX(Math.PI / 2)
            .translate(0, leg + 0.75, 0)
    ];
    for (const [x, z] of [
        [0.44, 0.44],
        [-0.44, 0.44],
        [0.44, -0.42],
        [-0.44, -0.42]
    ] as const)
        seat.push(
            put(
                cyl(0.055, 0.045, -leg, S, true),
                x * 1.14,
                leg / 2,
                z * 1.14,
                -z * 0.17,
                0,
                x * 0.17,
                dark
            )
        );
    const back = [
        paint(
            tube(
                [
                    [0.5, -0.1, -0.44],
                    [0.56, 0.7, -0.62],
                    [0.5, 1.4, -0.78],
                    [0, 1.72, -0.86],
                    [-0.5, 1.4, -0.78],
                    [-0.56, 0.7, -0.62],
                    [-0.5, -0.1, -0.44]
                ],
                0.06,
                14 + n * 12,
                S
            ),
            rim
        ),
        paint(
            tube(
                [
                    [0.3, -0.1, -0.56],
                    [0.32, 0.6, -0.66],
                    [0, 1.2, -0.77],
                    [-0.32, 0.6, -0.66],
                    [-0.3, -0.1, -0.56]
                ],
                0.045,
                10 + n * 10,
                S
            ),
            dark
        )
    ];
    return { seat: merge(seat), back: merge(back) };
}

export interface Parts {
    timber: BufferGeometry;
    gloss: BufferGeometry;
    wool: BufferGeometry;
    metal: BufferGeometry;
    paper: BufferGeometry;
    ember: BufferGeometry;
    walls: BufferGeometry;
}

/** x -15..15, y 1..13 on the painted wall. */
function paintUv(g: BufferGeometry, side = false) {
    const p = g.getAttribute("position"),
        uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
        uv[i * 2] = ((side ? p.getZ(i) : p.getX(i)) + 15) / 30;
        uv[i * 2 + 1] = (p.getY(i) - 1) / 12;
    }
    g.setAttribute("uv", new BufferAttribute(uv, 2));
    return g;
}

export function room(low: boolean): Parts {
    const r = rng(17),
        timber: BufferGeometry[] = [],
        gloss: BufferGeometry[] = [],
        wool: BufferGeometry[] = [],
        metal: BufferGeometry[] = [],
        paper: BufferGeometry[] = [],
        ember: BufferGeometry[] = [],
        N = low ? 14 : 22;
    let seed = 0;
    const B = (
            w: number,
            h: number,
            d: number,
            x: number,
            y: number,
            z: number,
            tone: string,
            ry = 0
        ) =>
            timber.push(
                put(paint(boxUv(new BoxGeometry(w, h, d), 3.2, ++seed), tone), x, y, z, 0, ry, 0)
            ),
        sheet = (
            k: keyof typeof AT,
            w: number,
            h: number,
            x: number,
            y: number,
            z: number,
            rx = 0,
            ry = 0,
            rz = 0,
            part = 0,
            parts = 1
        ) => {
            const [a, b, c, d] = AT[k],
                g = new PlaneGeometry(w, h),
                u = g.getAttribute("uv");
            for (let i = 0; i < u.count; i++)
                u.setXY(
                    i,
                    (a + ((part + u.getX(i)) * c) / parts) / 1024,
                    1 - (b + (1 - u.getY(i)) * d) / 1024
                );
            // Flat things turn round the vertical first, then lie down.
            paper.push(
                rx ? put(put(g, 0, 0, 0, 0, 0, rz), x, y, z, rx, ry, 0) : put(g, x, y, z, 0, ry, rz)
            );
        };
    const back = WALL;

    // ---- panelling, waist high ----
    const DARK = "#6b4426",
        MID = "#8a5a33",
        panels = (len: number, at: (x: number) => P3, ry: number) => {
            const put4 = (
                w: number,
                h: number,
                d: number,
                x: number,
                y: number,
                out: number,
                c: string
            ) => {
                const [X, , Z] = at(x),
                    s = Math.sin(ry),
                    k = Math.cos(ry);
                B(w, h, d, X + s * out, y, Z + k * out, c, ry);
            };
            put4(len, 3.76, 0.1, 0, FLOOR + 1.88, 0.03, "#4c2f1a");
            put4(len, 0.42, 0.2, 0, FLOOR + 0.21, 0.08, DARK);
            put4(len, 0.26, 0.17, 0, 0.8, 0.08, MID);
            put4(len, 0.13, 0.36, 0, 1, 0.15, "#a06a3c");
            const n = Math.round(len / 1.5);
            for (let i = 0; i <= n; i++) {
                const x = -len / 2 + (i * len) / n;
                put4(0.24, 3.2, 0.15, x, FLOOR + 2, 0.08, i % 2 ? MID : DARK);
                if (i < n)
                    put4(
                        len / n - 0.5,
                        2.5,
                        0.12,
                        x + len / n / 2,
                        FLOOR + 1.95,
                        0.05,
                        r() < 0.5 ? "#7b4f2c" : "#6f4728"
                    );
            }
        };
    panels(30, x => [x, 0, back], 0);
    panels(26, z => [-15, 0, z + 3], Math.PI / 2);
    panels(26, z => [15, 0, -z + 3], -Math.PI / 2);

    // ---- the window ----
    const wx = (WIN.x0 + WIN.x1) / 2,
        wy = (WIN.y0 + WIN.y1) / 2,
        ww = WIN.x1 - WIN.x0,
        wh = WIN.y1 - WIN.y0,
        FR = "#8d5c35";
    B(0.3, wh + 0.5, 0.34, WIN.x0 - 0.12, wy, back + 0.1, FR);
    B(0.3, wh + 0.5, 0.34, WIN.x1 + 0.12, wy, back + 0.1, FR);
    B(ww + 0.7, 0.34, 0.4, wx, WIN.y1 + 0.14, back + 0.1, FR);
    for (const x of BARS.x) B(0.17, wh, 0.2, x, wy, back + 0.08, FR);
    B(ww, 0.2, 0.24, wx, BARS.y, back + 0.09, FR);
    B(ww + 0.8, 0.15, 0.95, wx, WIN.y0 - 0.06, back + 0.42, "#b27a48");
    // Brass handles.
    for (const x of [BARS.x[0]! + 0.02, BARS.x[1]! + 0.02])
        metal.push(put(new BoxGeometry(0.07, 0.34, 0.1), x, 3.1, back + 0.24, 0, 0, 0, "#c99a45"));

    // ---- the Schank ----
    const cx = -5.75,
        cw = 8.7,
        cz = -8.35,
        cy = 0.62;
    B(cw, cy - FLOOR - 0.1, 1.3, cx, (cy + FLOOR) / 2, cz, "#5a2f18");
    B(cw + 0.1, 0.4, 1.42, cx, FLOOR + 0.2, cz, "#3b2110");
    for (let i = 0; i <= 6; i++)
        B(0.2, 2.9, 0.12, cx - cw / 2 + 0.1 + (i * (cw - 0.2)) / 6, -1.05, cz + 0.68, "#7d4524");
    for (let i = 0; i < 6; i++)
        B(0.95, 2.1, 0.1, cx - cw / 2 + 0.82 + i * 1.416, -1.05, cz + 0.66, "#71401f");
    B(cw + 0.3, 0.16, 1.62, cx, cy - 0.06, cz, "#a5683a");
    metal.push(put(new BoxGeometry(cw - 0.1, 0.05, 1.2), cx, cy + 0.04, cz - 0.05, 0, 0, 0, "#8d928c"));
    for (const [y, z, R] of [
        [cy - 0.08, cz + 0.86, 0.07],
        [FLOOR + 0.55, cz + 1, 0.06]
    ] as const)
        metal.push(put(cyl(R, R, cw, 8), cx, y, z, 0, 0, Math.PI / 2, "#c4923f"));
    // Taps: brass bridge, porcelain handles, one of them has been "coming" since spring.
    const tx = -4.55,
        tz = cz + 0.05;
    for (const s of [-0.72, 0.72]) {
        metal.push(put(cyl(0.12, 0.17, 1.25, N), tx + s, cy + 0.68, tz, 0, 0, 0, "#d0a04c"));
        metal.push(put(cyl(0.28, 0.3, 0.08, N), tx + s, cy + 0.1, tz, 0, 0, 0, "#c4923f"));
    }
    metal.push(put(cyl(0.2, 0.2, 2.3, N), tx, cy + 1.4, tz, 0, 0, Math.PI / 2, "#d9aa54"));
    for (const s of [-1.17, 1.17])
        metal.push(put(new SphereGeometry(0.24, N, 10), tx + s, cy + 1.4, tz, 0, 0, 0, "#d9aa54"));
    ["#8a2114", "#efe6cf", "#1f4a34"].forEach((c, i) => {
        const x = tx + (i - 1) * 0.72;
        metal.push(
            put(cyl(0.07, 0.07, 0.42, 8), x, cy + 1.38, tz + 0.32, Math.PI / 2, 0, 0, "#d9aa54")
        );
        metal.push(put(cyl(0.075, 0.05, 0.46, 8), x, cy + 1.2, tz + 0.52, 0, 0, 0, "#c4923f"));
        gloss.push(
            put(
                lathe(
                    [
                        [0.05, 0],
                        [0.07, 0.1],
                        [0.13, 0.5],
                        [0.12, 0.78],
                        [0.05, 0.88],
                        [0, 0.88]
                    ],
                    N
                ),
                x,
                cy + 1.52,
                tz + 0.3,
                -0.18,
                0,
                0,
                c
            )
        );
    });
    // Clean glasses, upside down on a towel.
    wool.push(put(new BoxGeometry(1.9, 0.05, 0.9), -7.2, cy + 0.09, cz, 0, 0.05, 0, "#d8cdb4"));
    const mugAt = (x: number, y: number, z: number, c: string, up = false) => {
        gloss.push(
            put(
                lathe(
                    [
                        [0, 0],
                        [0.21, 0],
                        [0.24, 0.62],
                        [0.2, 0.66],
                        [0, 0.66]
                    ],
                    N
                ),
                x,
                y,
                z,
                up ? 0 : 0,
                0,
                0,
                c
            ),
            put(new TorusGeometry(0.17, 0.04, 6, 12), x + 0.3, y + 0.34, z, 0, 0, 0, c)
        );
    };
    for (let i = 0; i < 6; i++)
        mugAt(-7.95 + (i % 3) * 0.66, cy + 0.12, cz - 0.22 + Math.floor(i / 3) * 0.55, "#aebbaa");
    // Three just poured. Nobody has claimed them yet.
    for (const x of [-3.1, -2.45]) {
        mugAt(x, cy + 0.07, cz + 0.3, "#d98a18", true);
        gloss.push(
            put(new SphereGeometry(0.25, N, 8), x, cy + 0.74, cz + 0.3, 0, 0, 0, "#fff3dc", 1, 0.55, 1)
        );
    }
    // Soda siphon.
    gloss.push(
        put(
            lathe(
                [
                    [0, 0],
                    [0.27, 0],
                    [0.29, 0.15],
                    [0.29, 0.75],
                    [0.12, 1.02],
                    [0.1, 1.1],
                    [0, 1.1]
                ],
                N
            ),
            -6.05,
            cy + 0.07,
            cz + 0.2,
            0,
            0,
            0,
            "#2a6f86"
        )
    );
    metal.push(
        put(cyl(0.11, 0.13, 0.22, 10), -6.05, cy + 1.25, cz + 0.2, 0, 0, 0, "#c9cdc6"),
        put(new BoxGeometry(0.4, 0.06, 0.09), -5.92, cy + 1.36, cz + 0.2, 0, 0, -0.25, "#c9cdc6")
    );
    // A stand of pretzels. The top one is from today.
    metal.push(
        put(cyl(0.03, 0.03, 1.9, 6), -1.95, cy + 1, cz - 0.25, 0, 0, 0, "#c4923f"),
        put(cyl(0.3, 0.32, 0.06, N), -1.95, cy + 0.1, cz - 0.25, 0, 0, 0, "#c4923f")
    );
    for (let i = 0; i < 3; i++) {
        const y = cy + 0.62 + i * 0.52,
            g = merge([
                tube(
                    [
                        [0, 0.12, 0],
                        [-0.3, 0.26, 0],
                        [-0.4, -0.02, 0],
                        [-0.16, -0.26, 0],
                        [0.1, -0.05, 0.03],
                        [0.24, 0.02, 0.03]
                    ],
                    0.062,
                    18,
                    6
                ),
                tube(
                    [
                        [0, 0.12, 0],
                        [0.3, 0.26, 0],
                        [0.4, -0.02, 0],
                        [0.16, -0.26, 0],
                        [-0.1, -0.05, -0.03],
                        [-0.24, 0.02, -0.03]
                    ],
                    0.062,
                    18,
                    6
                )
            ]);
        gloss.push(put(g, -1.95, y, cz - 0.05, 0, (i - 1) * 0.35, 0, i ? "#a3561a" : "#8a4512"));
    }
    // ---- shelves full of things that burn ----
    for (const y of [2.55, 4.25]) {
        B(5.9, 0.12, 0.62, -6.55, y, back + 0.36, "#8a5a33");
        for (let x = -9.3; x < -3.75;) {
            const h = 0.72 + r() * 0.55,
                w = 0.13 + r() * 0.09,
                c = ["#2f5a2c", "#7a3d10", "#a8a58c", "#8a5a14", "#5a1710", "#335a4c"][
                    Math.floor(r() * 6)
                ]!;
            x += w + 0.05;
            gloss.push(
                put(
                    lathe(
                        [
                            [0, 0],
                            [w, 0],
                            [w, h * 0.58],
                            [w * 0.36, h * 0.76],
                            [w * 0.32, h],
                            [0, h]
                        ],
                        low ? 9 : 14
                    ),
                    x,
                    y + 0.06,
                    back + 0.32 + r() * 0.12,
                    0,
                    0,
                    0,
                    c
                )
            );
            if (r() < 0.8)
                gloss.push(
                    put(
                        cyl(w * 1.04, w * 1.04, h * 0.26, low ? 9 : 14, true),
                        x,
                        y + 0.06 + h * 0.3,
                        back + 0.38,
                        0,
                        0,
                        0,
                        ["#e6d9b4", "#c9b98a", "#a3241a"][Math.floor(r() * 3)]!
                    )
                );
            x += w + 0.06 + (r() < 0.15 ? 0.4 : 0);
        }
    }

    // ---- the slate ----
    const sx = -2.25,
        sy = 3.72;
    sheet("slate", 1.8, 2.52, sx, sy, back + 0.13);
    B(2.04, 0.14, 0.12, sx, sy + 1.3, back + 0.1, "#b27a48");
    B(2.04, 0.14, 0.12, sx, sy - 1.3, back + 0.1, "#b27a48");
    B(0.14, 2.7, 0.12, sx - 0.95, sy, back + 0.1, "#b27a48");
    B(0.14, 2.7, 0.12, sx + 0.95, sy, back + 0.1, "#b27a48");

    // ---- pictures ----
    const framed = (k: keyof typeof AT, w: number, h: number, x: number, y: number, tilt: number) => {
        sheet(k, w, h, x, y, back + 0.1, 0, 0, tilt);
        timber.push(
            put(
                paint(boxUv(new BoxGeometry(w + 0.22, h + 0.22, 0.08), 2, ++seed), "#4a2a14"),
                x,
                y,
                back + 0.05,
                0,
                0,
                tilt
            )
        );
    };
    framed("team", 2.3, 1.64, 0.28, 3.7, -0.035);
    sheet("leaf", 0.7, 0.95, 0.75, 2.1, back + 0.06, 0, 0, 0.02);
    sheet("tin", 1.5, 1, -11.2, 3.2, back + 0.06, 0, 0, 0.01);
    framed("mat2", 0.9, 0.9, 9.35, 5.4, 0.02);

    // ---- coats ----
    B(4.3, 0.34, 0.12, 11.2, 3.55, back + 0.1, MID);
    B(4.5, 0.1, 0.6, 11.2, 4.05, back + 0.3, MID);
    const coat = (x: number, c: string, dark: string, h: number, w: number, k: number) => {
        const g = lathe(
                [
                    [0.02, 0],
                    [0.16, -0.05],
                    [w * 0.62, -0.32],
                    [w * 0.8, -0.8],
                    [w * 0.86, -h * 0.6],
                    [w, -h],
                    [w * 0.7, -h + 0.05]
                ],
                26
            ),
            p = g.getAttribute("position");
        for (let i = 0; i < p.count; i++) {
            const X = p.getX(i),
                Z = p.getZ(i),
                a = Math.atan2(Z, X),
                f = 1 + 0.09 * Math.sin(a * 7 + k) * smooth(-0.3, -h, p.getY(i));
            p.setXYZ(i, X * f, p.getY(i), Z * f * 0.42);
        }
        g.computeVertexNormals();
        wool.push(put(g, x, 3.5, back + 0.42, 0, 0, 0, c));
        for (const s of [-1, 1])
            wool.push(
                put(
                    cyl(0.13, 0.17, h * 0.62, 10),
                    x + s * w * 0.78,
                    3.5 - h * 0.44,
                    back + 0.5,
                    0,
                    0,
                    s * 0.1,
                    dark
                )
            );
        // Horn buttons.
        for (let i = 0; i < 4; i++)
            gloss.push(
                put(
                    new SphereGeometry(0.045, 6, 5),
                    x + 0.04,
                    2.9 - i * 0.42,
                    back + 0.42 + w * 0.38,
                    0,
                    0,
                    0,
                    "#d9c79a"
                )
            );
        metal.push(put(new SphereGeometry(0.06, 8, 6), x, 3.58, back + 0.34, 0, 0, 0, "#c4923f"));
    };
    coat(9.75, "#4d5a3c", "#434f34", 3.6, 0.62, 0);
    coat(11.1, "#5b3b26", "#4d3120", 3.1, 0.6, 2);
    coat(12.5, "#5c5f58", "#50534c", 3.5, 0.66, 4);
    // A hat with a feather. It has been here longer than the landlord.
    wool.push(
        put(
            lathe(
                [
                    [0.52, 0],
                    [0.5, 0.05],
                    [0.3, 0.07],
                    [0.26, 0.36],
                    [0.12, 0.42],
                    [0, 0.38]
                ],
                20
            ),
            10.4,
            4.1,
            back + 0.4,
            0,
            0,
            0.04,
            "#46543a"
        ),
        put(new BoxGeometry(0.03, 0.5, 0.1), 10.66, 4.5, back + 0.45, 0, 0, -0.4, "#c9b48a")
    );

    // ---- tiled stove ----
    const ox = -12.75,
        oz = -7.9,
        tiles = (w: number, h: number, y: number, z: number) => {
            gloss.push(put(new BoxGeometry(w, h, w * 0.85), ox, y, z, 0, 0, 0, "#1c4632"));
            const nx = Math.round(w / 0.62),
                ny = Math.round(h / 0.62);
            for (let i = 0; i < nx; i++)
                for (let k = 0; k < ny; k++) {
                    const X = ox - w / 2 + ((i + 0.5) * w) / nx,
                        Y = y - h / 2 + ((k + 0.5) * h) / ny,
                        c = ["#2d6b4b", "#28604a", "#347450"][Math.floor(r() * 3)]!;
                    gloss.push(
                        put(
                            new BoxGeometry(w / nx - 0.05, h / ny - 0.05, 0.08),
                            X,
                            Y,
                            z + w * 0.425 + 0.02,
                            0,
                            0,
                            0,
                            c
                        )
                    );
                    gloss.push(
                        put(
                            new BoxGeometry(0.08, h / ny - 0.05, (w * 0.85) / nx - 0.05),
                            ox + w / 2 + 0.02,
                            Y,
                            z - w * 0.425 + ((i + 0.5) * w * 0.85) / nx,
                            0,
                            0,
                            0,
                            c
                        )
                    );
                }
        };
    tiles(3.3, 3.1, FLOOR + 1.95, oz);
    tiles(2.5, 2.5, FLOOR + 5.1, oz - 0.15);
    for (const [w, y] of [
        [3.6, FLOOR + 0.2],
        [3.6, FLOOR + 3.6],
        [2.8, FLOOR + 6.45]
    ] as const)
        gloss.push(put(new BoxGeometry(w, 0.32, w * 0.88), ox, y, oz, 0, 0, 0, "#23563e"));
    metal.push(put(new BoxGeometry(1.1, 0.95, 0.12), ox, FLOOR + 1.35, oz + 1.5, 0, 0, 0, "#2a2723"));
    for (let i = 0; i < 4; i++)
        ember.push(
            put(
                new BoxGeometry(0.8, 0.07, 0.04),
                ox,
                FLOOR + 1.08 + i * 0.17,
                oz + 1.57,
                0,
                0,
                0,
                "#ff7a22"
            )
        );

    // A globe on a bracket, for the ones who read.
    ember.push(put(new SphereGeometry(0.42, 18, 14), 14.1, 3.5, -4.6, 0, 0, 0, "#ffd9a0"));
    metal.push(
        put(cyl(0.05, 0.05, 0.9, 8), 14.55, 3.05, -4.6, 0, 0, Math.PI / 2, "#c4923f"),
        put(cyl(0.16, 0.12, 0.14, 12), 14.1, 3.07, -4.6, 0, 0, 0, "#c4923f"),
        put(cyl(0.22, 0.22, 0.06, 14), 14.9, 3.05, -4.6, 0, 0, Math.PI / 2, "#c4923f")
    );

    // ---- the other tables ----
    const side = (x: number, z: number, R: number) => {
        gloss.push(put(cyl(R, R, 0.16, 36), x, -0.08, z, 0, 0, 0, "#8a5a30"));
        timber.push(put(paint(boxUv(cyl(0.2, 0.26, 2.5, 10), 2, ++seed), DARK), x, FLOOR + 1.25, z));
        timber.push(put(paint(boxUv(cyl(0.9, 1, 0.12, 16), 2, ++seed), DARK), x, FLOOR + 0.06, z));
    };
    const { seat, back: rest } = chair(false),
        sit = (x: number, z: number, ry: number) =>
            gloss.push(put(merge([seat.clone(), rest.clone()]), x, -0.8, z, 0, ry, 0));
    side(-11.4, 0.4, 2);
    sit(-11.2, -2.7, 0.1);
    sit(-13.6, 1.6, 2);
    sit(-10.2, 3.6, 3.4);
    // Somebody left in the middle of a hand of Schnapsen.
    [
        [-10.9, 1, 0.3, 0],
        [-11.3, 1.2, -0.1, 1],
        [-11.75, 1.15, -0.5, 2],
        [-11.4, 0, 0.8, 3],
        [-12.3, -0.3, 0.2, 4],
        [-12.24, -0.34, 0.34, 4]
    ].forEach(([x, z, a, k], i) =>
        sheet("cards", 0.5, 0.75, x!, 0.012 + i * 0.004, z!, -Math.PI / 2, 0, a!, k!, 5)
    );
    mugAt(-10.2, 0.02, -0.6, "#d98a18");
    gloss.push(put(new SphereGeometry(0.24, N, 8), -10.2, 0.67, -0.6, 0, 0, 0, "#fff3dc", 1, 0.45, 1));
    side(11.9, -4.6, 1.8);
    sit(10.1, -6, 0.9);
    sit(13.4, -6.6, -0.5);
    sheet("news", 1.7, 1.07, 11.8, 0.015, -4.3, -Math.PI / 2, 0, 0.25);
    // On the floor: the king that was missing, and the mat from under the leg.
    sheet("cards", 0.62, 0.93, -4.75, FLOOR + 0.02, 5.1, -Math.PI / 2, 0, 0.6, 2, 5);
    sheet("mat", 0.8, 0.8, 5.7, FLOOR + 0.02, 3.6, -Math.PI / 2, 0, 0.3);
    sheet("bill", 0.6, 0.6, -6.6, FLOOR + 0.02, 0.8, -Math.PI / 2, 0, 1.1);

    // ---- walls and ceiling ----
    const flat = (w: number, h: number, x: number, y: number) =>
            paintUv(new PlaneGeometry(w, h, 1, 1).translate(x, y, back)),
        L = 15,
        walls = [
            flat(WIN.x0 + L, 12, (WIN.x0 - L) / 2, 7),
            flat(L - WIN.x1, 12, (L + WIN.x1) / 2, 7),
            flat(ww, WIN.y0 - 1, wx, (WIN.y0 + 1) / 2),
            flat(ww, 13 - WIN.y1, wx, (13 + WIN.y1) / 2)
        ];
    for (const s of [-1, 1])
        walls.push(
            paintUv(put(new PlaneGeometry(26, 12), s * 15, 7, 3, 0, (-s * Math.PI) / 2, 0), true)
        );
    return {
        timber: merge(timber),
        gloss: merge(gloss),
        wool: merge(wool),
        metal: merge(metal),
        paper: merge(paper),
        ember: merge(ember),
        walls: merge(walls)
    };
}

/** The landlord's cat. He does what he wants, but he watches the game. Sits at the origin, looks to +Z. */
export function cat() {
    const fur = (
        g: BufferGeometry,
        white: (x: number, y: number, z: number) => number,
        k = 0,
        side = false
    ) => {
        // Ginger with darker rings, and a clean shirt.
        const p = g.getAttribute("position"),
            c = new Float32Array(p.count * 3);
        for (let i = 0; i < p.count; i++) {
            const x = p.getX(i),
                y = p.getY(i),
                z = p.getZ(i),
                s =
                    smooth(
                        0.1,
                        0.6,
                        Math.sin((side ? x : y) * 21 + Math.sin((side ? y : x) * 9) * 0.8 + k)
                    ) * 0.62,
                w = white(x, y, z);
            c[i * 3] = mix(mix(0.5, 0.2, s), 0.66, w);
            c[i * 3 + 1] = mix(mix(0.17, 0.05, s), 0.56, w);
            c[i * 3 + 2] = mix(mix(0.035, 0.012, s), 0.42, w);
        }
        g.setAttribute("color", new BufferAttribute(c, 3));
        g.deleteAttribute("uv");
        return g;
    };
    const none = () => 0,
        body = lathe(
            [
                [0, 0],
                [0.5, 0],
                [0.6, 0.16],
                [0.57, 0.42],
                [0.42, 0.78],
                [0.3, 1.02],
                [0.2, 1.16],
                [0, 1.2]
            ],
            20
        );
    body.scale(1, 1, 0.92);
    const legs = [-1, 1].map(s =>
            put(new CapsuleGeometry(0.125, 0.52, 4, 10), s * 0.16, 0.36, 0.4, -0.08)
        ),
        paws = [-1, 1].map(s =>
            put(new SphereGeometry(0.15, 10, 8), s * 0.17, 0.08, 0.52, 0, 0, 0, undefined, 1, 0.65, 1.3)
        ),
        hips = [-1, 1].map(s =>
            put(new SphereGeometry(0.3, 12, 8), s * 0.42, 0.24, 0.12, 0, 0, 0, undefined, 0.9, 0.9, 1.1)
        );
    const head = [
        fur(
            new SphereGeometry(0.36, 18, 14).scale(1.12, 0.92, 0.95),
            (_x, y, z) => smooth(0.22, 0.32, z) * smooth(0.06, -0.08, y)
        ),
        fur(
            put(new SphereGeometry(0.15, 12, 8), 0, -0.1, 0.3, 0, 0, 0, undefined, 1.25, 0.8, 0.8),
            () => 1
        ),
        ...[-1, 1].map(s =>
            fur(
                put(
                    new CylinderGeometry(0.02, 0.17, 0.32, 8),
                    s * 0.24,
                    0.34,
                    -0.02,
                    -0.08,
                    0,
                    -s * 0.32,
                    undefined,
                    1,
                    1,
                    0.55
                ),
                none,
                1
            )
        ),
        ...[-1, 1].map(s =>
            put(
                new CylinderGeometry(0.01, 0.1, 0.22, 6),
                s * 0.235,
                0.32,
                0.055,
                -0.08,
                0,
                -s * 0.32,
                "#d98a72",
                1,
                1,
                0.3
            )
        ),
        put(new SphereGeometry(0.045, 8, 6), 0, -0.02, 0.42, 0, 0, 0, "#b0564a")
    ];
    const eye = [-1, 1].flatMap(s => [
        put(
            new SphereGeometry(0.08, 12, 8),
            s * 0.15,
            0.07,
            0.288,
            0,
            s * 0.45,
            0,
            "#c9d23a",
            1,
            0.95,
            0.34
        ),
        put(
            new SphereGeometry(0.05, 8, 6),
            s * 0.158,
            0.07,
            0.303,
            0,
            s * 0.45,
            0,
            "#050504",
            0.42,
            1.2,
            0.34
        )
    ]);
    /** On all fours, side on. He gets up when it gets serious, and from thirteen he is twice as big. */
    const up = (
        spine: P3[],
        fat: number[],
        leg: number,
        x: number,
        tail: P3[],
        brush: number[],
        angry: boolean
    ) => {
        const g = [
            fur(
                sausage(spine, fat, 22, 14),
                (_x, y) => smooth(spine[0]![1] - 0.12, spine[0]![1] - 0.26, y),
                0,
                true
            ),
            fur(sausage(tail, brush, 18, 9), none, 1)
        ];
        for (const [a, z] of [
            [-x, 0.13],
            [-x + 0.09, -0.13],
            [x, 0.14],
            [x - 0.1, -0.13]
        ] as const) {
            g.push(
                fur(put(new CapsuleGeometry(0.085, leg - 0.17, 3, 9), a, leg / 2, z), (_x, y) =>
                    smooth(0.26, 0.12, y)
                )
            );
            g.push(
                fur(
                    put(
                        new SphereGeometry(0.1, 9, 6),
                        a - 0.04,
                        0.06,
                        z,
                        0,
                        0,
                        0,
                        undefined,
                        1.3,
                        0.62,
                        1
                    ),
                    () => 1
                )
            );
        }
        if (angry) {
            const c = new CatmullRomCurve3(spine.map(p => new Vector3(...p)));
            for (let i = 0; i < 11; i++) {
                const k = 0.1 + i * 0.08,
                    p = c.getPointAt(k),
                    t = c.getTangentAt(k),
                    a = Math.atan2(t.y, t.x);
                g.push(
                    fur(
                        put(
                            new CylinderGeometry(0.004, 0.06, 0.24, 5),
                            p.x - Math.sin(a) * 0.3,
                            p.y + Math.cos(a) * 0.3,
                            0,
                            0,
                            0,
                            a - 0.25
                        ),
                        none,
                        i
                    )
                );
            }
        }
        return merge(g);
    };
    return {
        stand: up(
            [
                [-0.62, 0.9, 0],
                [-0.3, 0.84, 0],
                [0.15, 0.82, 0],
                [0.62, 0.86, 0]
            ],
            [0.2, 0.27, 0.29, 0.24],
            0.72,
            0.45,
            [
                [0.55, 0.92, 0],
                [0.82, 1.1, 0],
                [0.86, 1.45, 0],
                [0.72, 1.78, 0],
                [0.82, 2, 0]
            ],
            [0.08, 0.08, 0.08, 0.07, 0.05],
            false
        ),
        arch: up(
            [
                [-0.55, 0.82, 0],
                [-0.32, 1.12, 0],
                [0.02, 1.36, 0],
                [0.34, 1.14, 0],
                [0.5, 0.78, 0]
            ],
            [0.17, 0.25, 0.28, 0.26, 0.2],
            0.86,
            0.38,
            [
                [0.45, 0.92, 0],
                [0.72, 1.12, 0],
                [0.76, 1.55, 0],
                [0.62, 2, 0],
                [0.68, 2.3, 0]
            ],
            [0.09, 0.17, 0.22, 0.2, 0.05],
            true
        ),
        body: merge([
            fur(
                body,
                (x, y, z) =>
                    smooth(0.12, 0.32, z) * smooth(0.3, 0.12, Math.abs(x)) * smooth(0.3, 0.6, y)
            ),
            ...legs.map(g => fur(g, (_x, y) => smooth(0.62, 0.3, y))),
            ...paws.map(g => fur(g, () => 1)),
            ...hips.map(g => fur(g, none, 2))
        ]),
        head: merge(head),
        eyes: merge(eye),
        /** Hangs over the edge of the sill and cannot keep still. */
        tail: fur(
            tube(
                [
                    [0, 0, 0],
                    [0.16, -0.02, 0.2],
                    [0.3, -0.16, 0.34],
                    [0.34, -0.55, 0.36],
                    [0.26, -0.95, 0.36],
                    [0.36, -1.22, 0.36]
                ],
                0.085,
                18,
                8
            ),
            none,
            1
        )
    };
}
