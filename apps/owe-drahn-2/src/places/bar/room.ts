/** The furniture: an eight-sided table, club chairs, panelling, and brass wherever two things meet. */
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry } from "three";
import { boxUv, lathe, merge, mix, paint, planar, put, smooth } from "../kit.ts";
import { WALL } from "./keeper.ts";
import { SIDE } from "./stone.ts";

export const FLOOR_Y = -2.7;
/** Middle to corner of the table. */
export const CORNER = SIDE / Math.cos(Math.PI / 8);
/** The mirror: from here on everything is there twice. */
export const MIRROR = { z: WALL.z, low: 1.5, high: 5.7 };

/** An eight-sided turned part with sharp edges and a flat side towards the player. */
export function eight(p: [number, number][]) {
    const g = lathe(p, 8)
        .rotateY(Math.PI / 8)
        .toNonIndexed();
    g.computeVertexNormals();
    return g;
}
const veneer = (g: BufferGeometry, seed: number, tone = "#ffffff") => paint(boxUv(g, 3.2, seed), tone);

export function tableWood() {
    const R = CORNER;
    return merge([
        veneer(
            eight([
                [R - 0.02, -0.15],
                [R - 0.02, -0.72],
                [R - 0.12, -0.78],
                [2.2, -1.05],
                [1.35, -1.3],
                [1.2, FLOOR_Y + 0.35]
            ]),
            1,
            "#c9b7ae"
        ),
        veneer(
            eight([
                [1.75, FLOOR_Y + 0.35],
                [1.9, FLOOR_Y + 0.12],
                [1.9, FLOOR_Y]
            ]),
            2,
            "#8d7f78"
        )
    ]);
}
export function tableBrass() {
    const R = CORNER;
    return merge([
        eight([
            [R - 0.1, 0],
            [R + 0.015, -0.005],
            [R + 0.03, -0.02],
            [R + 0.03, -0.13],
            [R + 0.01, -0.15],
            [R - 0.02, -0.15]
        ]),
        eight([
            [R - 0.015, -0.62],
            [R, -0.63],
            [R, -0.68],
            [R - 0.015, -0.69]
        ]),
        eight([
            [1.92, FLOOR_Y + 0.13],
            [1.93, FLOOR_Y + 0.02]
        ])
    ]);
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    put(new BoxGeometry(w, h, d), x, y, z);

/** The wall across the room and the two at the sides. */
export function panelling() {
    const g: BufferGeometry[] = [],
        z = WALL.z,
        b = WALL.bay,
        low = WALL.low,
        foot = low - 0.12 - FLOOR_Y;
    let s = 1;
    const add = (q: BufferGeometry, tone?: string) => g.push(veneer(q, s++, tone));
    // The cupboard under the ledge: one book-matched door to a pane.
    for (let i = -4; i <= 4; i++) {
        for (const k of [-1, 1])
            add(
                box(
                    b / 2 - 0.05,
                    foot - 0.32,
                    0.1,
                    i * b + (k * b) / 4,
                    FLOOR_Y + 0.26 + (foot - 0.32) / 2,
                    z + 0.78
                ),
                k > 0 ? "#ffffff" : "#e6d9d2"
            );
        // On a phone the wall stands higher, and there is a second row.
        for (const k of [-1, 1])
            add(
                box(b / 2 - 0.05, 1.3, 0.1, i * b + (k * b) / 4, FLOOR_Y - 0.52, z + 0.78),
                k > 0 ? "#e6d9d2" : "#ffffff"
            );
        // A post at every edge, up to the ceiling.
        add(box(0.36, 9.4, 0.34, (i + 0.5) * b, low + 4.7, z + 0.1), "#b7a49b");
    }
    add(box(36, foot + 1.6, 0.7, 0, FLOOR_Y + foot / 2 - 0.8, z + 0.4), "#3a2f2c");
    add(box(36, 0.26, 0.5, 0, WALL.high + 0.1, z + 0.02), "#c7b5ac");
    add(box(36, 4, 0.4, 0, MIRROR.high + 2, z), "#a08d85");
    for (const side of [-1, 1]) {
        const x = side * 14.2;
        add(
            put(new BoxGeometry(24, 1.6, 0.3), x + side * 0.1, -1.9, 2.4, 0, Math.PI / 2, 0),
            "#b7a49b"
        );
        add(
            put(new BoxGeometry(24, 8, 0.3), x + side * 0.1, WALL.high + 4.2, 2.4, 0, Math.PI / 2, 0),
            "#b7a49b"
        );
        // Under the bench.
        add(
            put(new BoxGeometry(18, 0.9, 1.5), x - side * 0.9, FLOOR_Y + 0.45, 1.5, 0, Math.PI / 2, 0),
            "#8d7f78"
        );
        for (let i = 0; i < 6; i++)
            add(box(0.24, 8, 0.36, x - side * 0.02, 2.4, -7.2 + i * b), "#b7a49b");
    }
    return merge(g);
}
export function panelBrass() {
    const g: BufferGeometry[] = [],
        z = WALL.z,
        b = WALL.bay;
    g.push(
        box(36, 0.05, 0.03, 0, WALL.low - 0.05, z + 0.93),
        box(36, 0.05, 0.05, 0, FLOOR_Y + 0.2, z + 0.84)
    );
    g.push(
        box(36, 0.05, 0.06, 0, WALL.high + 0.24, z + 0.26),
        box(36, 0.04, 0.06, 0, WALL.high - 0.02, z + 0.26)
    );
    g.push(box(36, 0.07, 0.06, 0, MIRROR.high, z + 0.22));
    for (let i = -4; i <= 4; i++) {
        for (const k of [-1, 1])
            g.push(box(0.035, 7.2, 0.05, (i + 0.5) * b + k * 0.18, WALL.low + 3.6, z + 0.27));
        g.push(
            box(0.03, 0.34, 0.05, i * b - 0.09, -2, z + 0.85),
            box(0.03, 0.34, 0.05, i * b + 0.09, -2, z + 0.85)
        );
        // A cube of brass and opal glass on every post.
        for (const [dx, dz] of [
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1]
        ] as const)
            g.push(box(0.035, 0.62, 0.035, (i + 0.5) * b + dx * 0.2, 2.5, z + 0.56 + dz * 0.2));
        g.push(
            box(0.46, 0.05, 0.46, (i + 0.5) * b, 2.82, z + 0.56),
            box(0.46, 0.05, 0.46, (i + 0.5) * b, 2.19, z + 0.56)
        );
    }
    for (const side of [-1, 1])
        for (const y of [-1.1, WALL.high + 0.18])
            g.push(put(new BoxGeometry(24, 0.05, 0.06), side * 14.08, y, 2.4, 0, Math.PI / 2, 0));
    return merge(g);
}
export const lanterns = () => {
    const g: BufferGeometry[] = [];
    for (let i = -4; i <= 4; i++)
        g.push(box(0.33, 0.56, 0.33, (i + 0.5) * WALL.bay, 2.5, WALL.z + 0.56));
    return merge(g);
};
export const ledge = () => merge([box(36, 0.1, 0.98, 0, WALL.low - 0.05, WALL.z + 0.43)]);

/** Leather in upright channels, bent round whoever sits there. Origin: the seat. +z: the table. */
function shell(
    R: number,
    r: number,
    low: number,
    high: number,
    reach: number,
    ribs: number,
    per: number
) {
    const N = ribs * per,
        prof: [number, number, number][] = [
            [1, low, 0.5],
            [1, high - 0.1, 0.8],
            [0.8, high - 0.02, 1],
            [0.5, high, 1.15],
            [0.18, high - 0.03, 1],
            [0, high - 0.13, 0.85],
            [0.04, mix(low, high, 0.5), 0.7],
            [0.1, low + 0.3, 0.4]
        ],
        pos: number[] = [],
        col: number[] = [],
        ix: number[] = [];
    for (let i = 0; i <= N; i++) {
        const u = i / N,
            a = -Math.PI / 2 + (u - 0.5) * 2 * reach,
            // The arms come down towards the front.
            drop = smooth(0.55, 1, Math.abs(u - 0.5) * 2) * 0.34,
            rib = Math.abs(Math.sin(u * ribs * Math.PI));
        for (const [k, y, l] of prof) {
            const puff = 0.07 * (1 - k) * Math.sqrt(rib),
                q = r + (R - r) * k - puff,
                h = y - drop * smooth(low, high, y);
            pos.push(Math.cos(a) * q, h, Math.sin(a) * q);
            const c = l * mix(1, 0.32 + 0.68 * Math.sqrt(rib), 1 - k);
            col.push(c, c, c);
        }
    }
    const W = prof.length;
    for (let i = 0; i < N; i++)
        for (let j = 0; j < W - 1; j++) {
            const a = i * W + j,
                b = a + W;
            ix.push(a, a + 1, b, b, a + 1, b + 1);
        }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
    g.setIndex(ix);
    g.computeVertexNormals();
    return g;
}
export function chairLeather() {
    const seat = lathe(
        [
            [0.9, -0.3],
            [0.96, -0.22],
            [0.96, -0.1],
            [0.88, -0.02],
            [0.5, 0.02],
            [0, 0.03]
        ],
        22
    );
    return merge([shell(1.2, 1.0, -0.85, 0.42, 1.75, 11, 3), paint(seat, "#d8d8d8")]);
}
export function chairFrame() {
    const g: BufferGeometry[] = [
        new CylinderGeometry(1.0, 1.0, 0.07, 20, 1, true).translate(0, -0.32, 0)
    ];
    for (const [x, z] of [
        [-0.62, -0.62],
        [0.62, -0.62],
        [-0.62, 0.62],
        [0.62, 0.62]
    ] as const)
        g.push(put(new CylinderGeometry(0.06, 0.035, 1.6, 6), x, FLOOR_Y + 0.8 + 0.8, z));
    return merge(g);
}
/** Benches along the side walls. Computers see them, phones do not. */
export function benches() {
    const g: BufferGeometry[] = [];
    for (const side of [-1, 1]) {
        const x = side * 14;
        for (let i = 0; i < 18; i++) {
            const z = -7 + i * 1.0;
            g.push(
                put(
                    new CylinderGeometry(0.5, 0.5, 1.5, 10),
                    x - side * 0.05,
                    -0.95,
                    z,
                    0,
                    0,
                    0,
                    i % 2 ? "#ffffff" : "#e4e4e4",
                    0.75,
                    1,
                    1
                )
            );
            g.push(
                put(
                    new CylinderGeometry(0.5, 0.5, 1.5, 10),
                    x - side * 0.9,
                    -1.68,
                    z,
                    0,
                    0,
                    Math.PI / 2,
                    "#d8d8d8",
                    0.36,
                    1,
                    1
                )
            );
        }
    }
    return merge(g);
}
/** Small eight-sided tables in front of the benches. */
export function sideTables(part: "wood" | "brass" | "glow") {
    const g: BufferGeometry[] = [];
    for (const side of [-1, 1])
        for (const z of [-5, 1.4]) {
            const x = side * 11.2,
                y = -0.75;
            const p =
                part === "wood"
                    ? [
                          veneer(
                              eight([
                                  [1.28, -0.08],
                                  [1.28, -0.3],
                                  [0.3, -0.45],
                                  [0.24, -1.85],
                                  [0.8, -1.95]
                              ]),
                              3,
                              "#b7a49b"
                          )
                      ]
                    : part === "brass"
                      ? [
                            eight([
                                [1.18, 0.015],
                                [1.31, 0.01],
                                [1.31, -0.08],
                                [1.28, -0.09]
                            ])
                        ]
                      : [
                            planar(
                                eight([
                                    [1.19, 0.005],
                                    [0, 0.006]
                                ]),
                                2.2
                            )
                        ];
            for (const q of p) g.push(q.translate(x, y, z));
        }
    return merge(g);
}

/** A little tray at the edge of the table, for glasses. Its middle is at the origin, the table is at -z. */
export const trayTop = () => box(1.9, 0.03, 1.02, 0, -0.03, 0);
export const trayWood = () =>
    merge([
        veneer(box(1.96, 0.24, 1.08, 0, -0.175, 0), 4),
        // Two brackets carry it.
        veneer(put(new BoxGeometry(0.12, 0.16, 1), -0.6, -0.42, -0.2, 0.32), 5, "#8d7f78"),
        veneer(put(new BoxGeometry(0.12, 0.16, 1), 0.6, -0.42, -0.2, 0.32), 6, "#8d7f78")
    ]);
export const trayBrass = () =>
    merge([
        box(2, 0.09, 0.04, 0, -0.02, 0.54),
        box(0.04, 0.09, 1.08, -0.98, -0.02, 0),
        box(0.04, 0.09, 1.08, 0.98, -0.02, 0),
        box(1.98, 0.03, 0.02, 0, -0.27, 0.545)
    ]);
