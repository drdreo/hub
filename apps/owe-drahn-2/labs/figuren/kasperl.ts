/**
 * Take C, "Kasperltheater": glove puppets behind a little stage with six light bulbs. Owe drahn puts one out.
 * When the lights are gone the glove slips off, and a bare hand has to carry on alone.
 */
import { SphereGeometry, Vector3, type Bone, type MeshStandardMaterial, type SkinnedMesh } from "three";
import { C, clamp, lerp, smooth, type Actor } from "./actor.ts";
import {
    ball,
    Block,
    both,
    box,
    copy,
    limb,
    mixHex,
    place,
    plain,
    Puppet,
    sweep,
    type Part,
    type Shape
} from "./kit.ts";
import {
    browBar,
    face,
    hand,
    jawBase,
    mouthCut,
    poseFace,
    poseHand,
    tuft,
    type EyeSpec
} from "./percht.ts";

interface Role {
    skin: string;
    gown: [string, string];
    head: Block;
    jaw: Block;
    eye: EyeSpec;
    brow: Part | null;
    browAt: [number, number, number];
    lid?: string;
    teeth?: [number, number][];
    toothZ?: number;
    /** The hat sits loosely and flops. */ hat?: { at: [number, number, number]; parts: Part[] };
    more?(p: Puppet, head: Bone, jaw: Bone, chest: Bone): void;
}
const S = { cell: 0.055, chisel: 0.012, mark: 0.2 };
const soft = { ...S, chisel: 0, wood: 0 };
/** The usual puppet head: round, big nose, red cheeks. */
const basic = (c: string, nose: number, noseC = c) => {
    const b = new Block(0.5)
        .glue(ball(0, 0.92, 0, 0.72, 0.8, 0.68), c)
        .glue(both(ball(0.4, 0.74, 0.4, 0.25, 0.2, 0.22)), c, 0.14)
        .glue(both(limb([0.1, 1.2, 0.6], [0.45, 1.24, 0.46], 0.09)), c, 0.12)
        .glue(limb([0, 1.0, 0.6], [0, 0.86, 0.68 + nose], 0.1, 0.15), noseC, 0.08)
        .cut(both(ball(0.27, 1.04, 0.66, 0.2, 0.19, 0.14)), mixHex(c, "#5a2410", 0.6), 0.07);
    mouthCut(b, 0.5, 0.5, 0.18);
    return b
        .paint(both(ball(0.44, 0.74, 0.5, 0.17, 0.15, 0.2)), "#e2462f", 0.13)
        .paint(box(0, 0.535, 0.7, 0.42, 0.045, 0.6), "#b3221a", 0.03);
};
const chin = (c: string, out = 0.12) =>
    jawBase(
        new Block(0.5)
            .glue(ball(0, 0.28, 0.22, 0.48, 0.24, 0.44), c)
            .glue(ball(0, 0.2, 0.5 + out * 0.5, 0.2, 0.17, 0.15 + out), c, 0.12)
            .paint(box(0, 0.41, 0.6, 0.42, 0.05, 0.6), "#b3221a", 0.03)
    ).glue(ball(0, 0.4, 0.38, 0.2, 0.07, 0.24), "#e8697a", 0.04, 0.3);
const EYE: EyeSpec = { x: 0.27, y: 1.04, z: 0.54, r: 0.195, iris: "#2f6fae", p: 0.36 };
const star = (r: number, c: string) => {
    const b = new Block(0.3);
    for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        b.glue(limb([0, 0, 0], [Math.sin(a) * r, Math.cos(a) * r, 0], r * 0.42, r * 0.1), c, 0.02);
    }
    return b.carve({ cell: 0.045, chisel: 0, wood: 0 });
};

const ROLES: (() => Role)[] = [
    // 0 Kasperl himself
    () => ({
        skin: "#f0b98a",
        gown: ["#d3261a", "#f2c230"],
        head: basic("#f0b98a", 0.42, "#e2462f"),
        jaw: chin("#f0b98a", 0.3),
        eye: EYE,
        brow: browBar("#6b3a1a", 0.2, 0.055, 0.07),
        browAt: [0.28, 1.34, 0.62],
        teeth: [
            [-0.2, 0.09],
            [0, 0.1],
            [0.2, 0.09]
        ],
        hat: {
            at: [0, 1.32, -0.05],
            parts: [
                sweep(
                    [
                        [0, -0.1, 0],
                        [0, 0.5, -0.06],
                        [0.3, 0.98, -0.1],
                        [0.85, 1.02, -0.02],
                        [1.12, 0.55, 0.08]
                    ],
                    k => 0.72 * (1 - k) ** 0.8 + 0.06,
                    k => (Math.floor(k * 7) % 2 ? "#f2c230" : "#d3261a"),
                    { steps: 40, sides: 20, wood: 0, rough: 0.85 }
                ),
                place(
                    plain(new SphereGeometry(0.14, 14, 10), "#f6d04a", { rough: 0.15 }),
                    1.14,
                    0.42,
                    0.1
                ),
                sweep(
                    Array.from({ length: 17 }, (_, i) => [
                        Math.sin((i / 16) * Math.PI * 2) * 0.68,
                        -0.08,
                        Math.cos((i / 16) * Math.PI * 2) * 0.68
                    ]),
                    () => 0.1,
                    () => "#fff0cf",
                    { steps: 26, sides: 8, wood: 0, rough: 0.95 }
                )
            ]
        }
    }),
    // 1 the constable
    () => ({
        skin: "#eeb28c",
        gown: ["#1f6fb8", "#e8c14a"],
        head: basic("#eeb28c", 0.2, "#dd6a50"),
        jaw: chin("#eeb28c", 0.05),
        eye: { ...EYE, iris: "#5a4a2a" },
        brow: browBar("#3a2417", 0.22, 0.08, 0.03),
        browAt: [0.28, 1.32, 0.62],
        hat: {
            at: [0, 1.3, -0.02],
            parts: [
                new Block(0.25)
                    .glue(ball(0, 0.08, 0, 0.76, 0.56, 0.74), "#17457a")
                    .cut(box(0, -0.55, 0, 1, 0.5, 1), "#0e2a4a", 0.03)
                    .glue(ball(0, -0.02, 0.58, 0.5, 0.05, 0.36), "#101a26", 0.03)
                    .glue(ball(0, 0.66, 0, 0.16, 0.08, 0.16), "#f0c94a", 0.03)
                    .glue(limb([0, 0.66, 0], [0, 1.15, 0], 0.09, 0.015), "#f0c94a", 0.04)
                    .glue(ball(0, 0.26, 0.68, 0.17, 0.17, 0.07), "#f0c94a", 0.02)
                    .carve(soft)
            ]
        },
        more(p, h) {
            for (const s of [-1, 1])
                p.hang(
                    new Block(0.8)
                        .glue(
                            limb([s * 0.05, 0.66, 0.78], [s * 0.34, 0.6, 0.68], 0.12, 0.1),
                            "#3a2417",
                            0.05
                        )
                        .glue(
                            limb([s * 0.34, 0.6, 0.68], [s * 0.62, 0.8, 0.5], 0.1, 0.025),
                            "#3a2417",
                            0.05
                        )
                        .carve({ cell: 0.05, chisel: 0.04, mark: 0.08, wood: 0 }),
                    h
                );
        }
    }),
    // 2 the princess
    () => ({
        skin: "#f7cda6",
        gown: ["#f0b01c", "#fff0c4"],
        head: basic("#f7cda6", 0.08).glue(ball(0, 1.12, -0.14, 0.78, 0.76, 0.66), "#f3bc2a", 0.04),
        jaw: chin("#f7cda6", 0),
        eye: { ...EYE, r: 0.21, iris: "#3f9a6a", p: 0.4 },
        brow: browBar("#a86a14", 0.17, 0.035, 0.06),
        browAt: [0.28, 1.36, 0.58],
        lid: "#7fb6d8",
        hat: {
            at: [0, 1.72, 0.05],
            parts: [
                (() => {
                    const b = new Block(0.18);
                    for (let i = 0; i < 9; i++) {
                        const a = (i / 9) * Math.PI * 2;
                        b.glue(
                            limb(
                                [Math.sin(a) * 0.34, 0, Math.cos(a) * 0.34],
                                [Math.sin(a) * 0.42, 0.34, Math.cos(a) * 0.42],
                                0.12,
                                0.03
                            ),
                            "#ffe07a",
                            0.04
                        );
                        if (i % 3 === 0)
                            b.glue(
                                ball(Math.sin(a) * 0.45, 0.4, Math.cos(a) * 0.45, 0.07),
                                "#e2466a",
                                0.01
                            );
                    }
                    return b.carve(soft);
                })()
            ]
        },
        more(p, h) {
            for (const s of [-1, 1]) {
                const b = new Block(0.6);
                for (let i = 0; i < 6; i++)
                    b.glue(
                        ball(
                            s * (0.78 + Math.sin(i * 0.7) * 0.1),
                            0.98 - i * 0.24,
                            0.05 + (i % 2) * 0.07,
                            0.2 - i * 0.012,
                            0.18,
                            0.18
                        ),
                        "#f3bc2a",
                        0.03
                    );
                b.glue(ball(s * 0.76, -0.42, 0.08, 0.13, 0.1, 0.13), "#e2466a", 0.02).glue(
                    ball(s * 0.76, -0.6, 0.08, 0.13, 0.16, 0.12),
                    "#f3bc2a",
                    0.03
                );
                p.hang(b.carve({ ...S, chisel: 0.02, mark: 0.1 }), h);
            }
        }
    }),
    // 3 the wizard
    () => ({
        skin: "#d8b8a8",
        gown: ["#5a34c8", "#f2d24a"],
        head: basic("#d8b8a8", 0.34, "#c98a8a"),
        jaw: chin("#d8b8a8", 0),
        eye: { ...EYE, iris: "#8a3fd0", p: 0.28 },
        brow: new Block(0.9)
            .glue(limb([-0.24, -0.03, 0], [0.08, 0.05, 0.04], 0.07, 0.1), "#e9e6f0", 0.05)
            .glue(limb([0.08, 0.05, 0.04], [0.4, 0.16, -0.04], 0.1, 0.02), "#e9e6f0", 0.05)
            .carve({ cell: 0.05, chisel: 0.03, mark: 0.1, wood: 0 }),
        browAt: [0.28, 1.34, 0.62],
        hat: {
            at: [0, 1.47, -0.1],
            parts: [
                sweep(
                    [
                        [0, -0.1, 0],
                        [0, 0.5, 0],
                        [-0.06, 1.0, -0.05],
                        [0.1, 1.5, -0.12]
                    ],
                    k => 0.66 * (1 - k) ** 0.9 + 0.02,
                    () => "#4a27b0",
                    { steps: 24, sides: 20, wood: 0, rough: 0.8 }
                ),
                new Block(0.8).glue(ball(0, -0.08, 0, 1.0, 0.09, 0.98), "#4a27b0").carve(soft),
                place(star(0.16, "#f7d84a"), 0.05, 0.28, 0.5, -0.45),
                place(star(0.12, "#f7d84a"), -0.3, 0.62, 0.3, -0.45, -0.7),
                place(star(0.12, "#f7d84a"), 0.3, 0.7, 0.24, -0.4, 0.8),
                place(star(0.13, "#f7d84a"), 0.1, 0.4, -0.5, 0.4, Math.PI)
            ]
        },
        more(p, _h, j) {
            for (let row = 0; row < 3; row++)
                for (let i = 0; i < 7; i++) {
                    const a = ((i - 3) / 3) * 1.1;
                    p.hang(
                        place(
                            tuft(
                                1.0 - Math.abs(a) * 0.35 - row * 0.12,
                                0.14,
                                "#ffffff",
                                "#d8d4e6",
                                0.14
                            ),
                            Math.sin(a) * (0.44 - row * 0.08),
                            -0.28 - row * 0.05,
                            0.18 + Math.cos(a) * (0.42 - row * 0.05),
                            0,
                            a,
                            0
                        ),
                        j
                    );
                }
        }
    }),
    // 4 the crocodile
    () => {
        const c = "#3fa552",
            d = "#1f6a3a";
        const head = new Block(0.45)
            .glue(ball(0, 0.92, -0.1, 0.66, 0.62, 0.62), c)
            .glue(limb([0, 0.78, 0.2], [0, 0.68, 1.25], 0.4, 0.28), c, 0.14)
            .glue(both(ball(0.32, 1.34, 0.22, 0.29, 0.29, 0.27)), c, 0.1)
            .glue(both(ball(0.14, 0.92, 1.38, 0.13, 0.11, 0.14)), c, 0.07)
            .cut(both(ball(0.14, 0.99, 1.45, 0.05, 0.05, 0.06)), "#0f3a20", 0.02);
        for (let i = 0; i < 5; i++)
            head.glue(
                ball(0, 1.42 - i * 0.12, -0.42 - Math.sin(i * 0.7) * 0.2, 0.09, 0.15, 0.12),
                d,
                0.05
            );
        mouthCut(head, 0.52, 0.8, 0.05);
        head.paint(both(ball(0.42, 0.8, 0.7, 0.05)), d, 0.03).paint(
            both(ball(0.36, 0.86, 0.95, 0.05)),
            d,
            0.03
        );
        const jaw = jawBase(
            new Block(0.45)
                .glue(ball(0, 0.26, 0, 0.5, 0.24, 0.4), c)
                .glue(limb([0, 0.28, 0.2], [0, 0.32, 1.22], 0.34, 0.24), "#cfe08a", 0.1)
        ).glue(limb([0, 0.4, 0.3], [0, 0.4, 1.05], 0.16, 0.13), "#e2476c", 0.03, 0.3);
        return {
            skin: c,
            gown: [d, "#cfe08a"],
            head,
            jaw,
            eye: { x: 0.32, y: 1.38, z: 0.34, r: 0.21, iris: "#f0c12a", p: 0.2 },
            brow: browBar(d, 0.2, 0.06, 0.02),
            browAt: [0.32, 1.66, 0.42],
            lid: "#2f8a44",
            more(p, h, j) {
                for (const s of [-1, 1])
                    for (let i = 0; i < 6; i++) {
                        const z = 0.45 + i * 0.17,
                            x = s * (0.36 - i * 0.022);
                        const t = () => plain(new SphereGeometry(1, 7, 6), "#fbf3dc", { rough: 0.25 });
                        p.hang(place(t(), x, 0.47, z, 0, 0, 0, [0.05, 0.12, 0.055]), h);
                        if (i % 2)
                            p.hang(place(t(), x * 0.86, -0.04, z, 0, 0, 0, [0.045, 0.1, 0.05]), j);
                    }
                for (const s of [-1, 1])
                    p.hang(place(t0(), s * 0.15, 0.45, 1.44, 0, 0, 0, [0.05, 0.11, 0.05]), h);
            }
        };
        function t0() {
            return plain(new SphereGeometry(1, 7, 6), "#fbf3dc", { rough: 0.25 });
        }
    },
    // 5 grandmother
    () => ({
        skin: "#f2c0a0",
        gown: ["#ee7aa6", "#fff0f2"],
        head: basic("#f2c0a0", 0.14, "#e88a78")
            .glue(ball(0, 1.12, -0.16, 0.8, 0.74, 0.66), "#d9d5dd", 0.05)
            .glue(ball(0, 1.92, -0.12, 0.36, 0.32, 0.34), "#d9d5dd", 0.05),
        jaw: chin("#f2c0a0", 0.08),
        eye: { ...EYE, r: 0.18, iris: "#5a7a9a", p: 0.32 },
        brow: browBar("#b9b3c0", 0.18, 0.05, 0.05),
        browAt: [0.28, 1.36, 0.6],
        teeth: [[0.1, 0.11]],
        more(p, h) {
            const round = (s: number) =>
                sweep(
                    Array.from({ length: 13 }, (_, i) => [
                        s * 0.29 + Math.cos((i / 12) * Math.PI * 2) * 0.27,
                        1.0 + Math.sin((i / 12) * Math.PI * 2) * 0.26,
                        0.82
                    ]),
                    () => 0.03,
                    () => "#c9962a",
                    { steps: 26, sides: 6, wood: 0, rough: 0.2 }
                );
            p.hang(round(1), h).hang(round(-1), h);
            p.hang(
                sweep(
                    [
                        [-0.04, 1.04, 0.82],
                        [0, 1.07, 0.85],
                        [0.04, 1.04, 0.82]
                    ],
                    () => 0.028,
                    () => "#c9962a",
                    { steps: 4, sides: 6, wood: 0 }
                ),
                h
            );
            for (const s of [-1, 1])
                p.hang(
                    sweep(
                        [
                            [s * 0.55, 1.04, 0.8],
                            [s * 0.72, 1.06, 0.5],
                            [s * 0.78, 1.04, 0.1]
                        ],
                        () => 0.026,
                        () => "#c9962a",
                        { steps: 8, sides: 6, wood: 0 }
                    ),
                    h
                );
            p.hang(
                place(
                    sweep(
                        [
                            [-0.5, 0, 0],
                            [0, 0, 0],
                            [0.5, 0, 0]
                        ],
                        () => 0.028,
                        () => "#c94a78",
                        { steps: 6, sides: 6 }
                    ),
                    0,
                    1.95,
                    -0.02,
                    0,
                    0,
                    0.5
                ),
                h
            );
        }
    }),
    // 6 the bedsheet ghost
    () => {
        const c = "#ece7da";
        const head = new Block(0.9)
            .glue(ball(0, 0.98, 0, 0.74, 0.86, 0.66), c)
            .glue(ball(0, 0.4, 0, 0.72, 0.6, 0.6), c, 0.2)
            .cut(both(ball(0.27, 1.06, 0.6, 0.24, 0.3, 0.22)), "#17131a", 0.05);
        mouthCut(head, 0.5, 0.3, 0.3);
        return {
            skin: c,
            gown: ["#e3ddcf", "#b9b2c4"],
            head,
            jaw: jawBase(new Block(0.9).glue(ball(0, 0.22, 0.08, 0.62, 0.32, 0.56), c)),
            eye: { x: 0.27, y: 1.06, z: 0.46, r: 0.2, iris: "#8fb0c4", p: 0.24, white: "#fdfaf0" },
            brow: null,
            browAt: [0.27, 1.4, 0.6],
            lid: "#c9c3b4",
            hat: {
                at: [0, 1.7, -0.05],
                parts: [
                    // the knot and corner of the sheet
                    sweep(
                        [
                            [0, -0.05, 0],
                            [0.05, 0.25, 0],
                            [0.3, 0.5, 0],
                            [0.5, 0.35, 0.05]
                        ],
                        k => 0.22 * (1 - k) + 0.05 * Math.sin(k * 9) ** 2 + 0.02,
                        () => c,
                        { steps: 16, sides: 10, wood: 0, rough: 0.95 }
                    )
                ]
            }
        };
    },
    // 7 the robber
    () => ({
        skin: "#c98a5c",
        gown: ["#6b3f1f", "#c9a05a"],
        head: basic("#c98a5c", 0.3, "#c2553c"),
        jaw: chin("#c98a5c", 0.1),
        eye: { ...EYE, iris: "#3a2412", p: 0.34 },
        brow: browBar("#1d1210", 0.26, 0.11, 0.02),
        browAt: [0.26, 1.3, 0.66],
        teeth: [
            [-0.22, 0.1],
            [0.12, 0.13]
        ],
        hat: {
            at: [0, 1.36, -0.02],
            parts: [
                new Block(0.85)
                    .glue(ball(0, 0.24, 0, 0.58, 0.5, 0.56), "#4a2f1c")
                    .cut(ball(0, 0.82, 0, 0.18, 0.2, 0.6), "#352012", 0.14)
                    .glue(ball(0, -0.04, 0, 1.12, 0.09, 1.0), "#4a2f1c", 0.08)
                    .paint(box(0, 0.17, 0, 0.66, 0.05, 0.66), "#b8342a", 0.02)
                    .carve({ ...soft, chisel: 0.02 }),
                sweep(
                    [
                        [-0.5, 0.05, 0.1],
                        [-0.75, 0.6, 0],
                        [-0.6, 1.1, -0.15],
                        [-0.25, 1.35, -0.25]
                    ],
                    k => 0.03 + 0.13 * Math.sin(Math.min(1, k * 1.08) * Math.PI) ** 0.7,
                    k => (k > 0.75 ? "#f4efe0" : k > 0.5 ? "#d3261a" : "#2f7a4a"),
                    { steps: 20, sides: 8, wood: 0, flat: 0.3, rough: 0.8 }
                )
            ]
        },
        more(p, h, j) {
            for (let row = 0; row < 2; row++)
                for (let i = 0; i < 9; i++) {
                    const a = ((i - 4) / 4) * 1.5;
                    p.hang(
                        place(
                            tuft(0.4 + (i % 3) * 0.08, 0.13, "#1d1210", "#3a2418", 0.16),
                            Math.sin(a) * (0.5 - row * 0.1),
                            -0.2 - row * 0.1,
                            0.16 + Math.cos(a) * 0.42,
                            0,
                            a,
                            0
                        ),
                        j
                    );
                }
            for (const s of [-1, 1])
                p.hang(
                    place(
                        tuft(0.4, 0.13, "#1d1210", "#3a2418", 0.1),
                        s * 0.62,
                        0.75,
                        0.2,
                        0,
                        s,
                        s * 0.2
                    ),
                    h
                );
        }
    })
];

const gownShape: Shape = {
    f: (x, y, z) => {
        const a = Math.atan2(x, z),
            k = clamp((0.95 - y) / 1.9),
            R =
                0.27 +
                0.5 * k ** 0.8 +
                0.055 * k * Math.cos(a * 11 + Math.sin(y * 3) * 0.8) +
                0.03 * Math.cos(a * 5 + 1);
        return Math.max((Math.sqrt(x * x + z * z) - R) * 0.75, y - 0.98, -0.95 - y);
    },
    b: [-0.95, -0.95, -0.95, 0.95, 1.0, 0.95]
};
const NECK = 0.42; // above the chest
const CHEST = 0.86;
export const SILL = { y: 0.34, z: 1.02 };

export function kasperl(look: number, mat: MeshStandardMaterial) {
    const m = ROLES[look % 8]!(),
        cell = 0.06,
        p = new Puppet();
    const chest = p.bone(null, 0, CHEST, 0),
        head = p.bone(chest, 0, NECK, 0),
        jaw = p.bone(head, 0, 0.5, 0.02);
    const HS = 0.86;
    p.hang(
        m.head
            .glue(limb([0, -0.12, -0.05], [0, 0.4, -0.05], 0.24, 0.34), m.skin, 0.04)
            .carve({ cell, chisel: 0.014, mark: 0.2 }),
        head
    );
    p.hang(place(m.jaw.carve({ cell, chisel: 0.014 }), 0, -0.5, -0.02), jaw);
    const f = face(p, head, m.eye, m.lid ?? mixHex(m.skin, "#8a3a1a", 0.22), m.brow, m.browAt);
    for (const [x, h] of m.teeth ?? [])
        p.hang(
            place(
                plain(new SphereGeometry(1, 8, 6), "#fbf0cf", { rough: 0.3 }),
                x,
                0.47,
                (m.toothZ ?? 0.62) - x * x,
                0,
                0,
                0,
                [0.085, h, 0.06]
            ),
            head
        );
    let hat: Bone | null = null;
    if (m.hat) {
        hat = p.bone(head, ...m.hat.at);
        for (const q of m.hat.parts) p.hang(q, hat);
    }
    m.more?.(p, head, jaw, chest);

    // The gown bends between the stage and the chest.
    const gown = new Block(0.95)
        .glue(gownShape, m.gown[0])
        .paint(box(0, 0.02, 0, 2, 0.05, 2), m.gown[1], 0.02)
        .paint(box(0, -0.12, 0, 2, 0.025, 2), m.gown[1], 0.02);
    for (let i = 0; i < 3; i++)
        gown.glue(ball(0, 0.68 - i * 0.25, 0.36 + i * 0.12, 0.075, 0.075, 0.05), m.gown[1], 0.02, 0.3);
    p.hang(gown.carve({ cell: 0.085, chisel: 0, wood: 0 }), p.root, chest, (_x, y) =>
        smooth(y, -0.5, 0.75)
    );
    // Ruff.
    p.hang(
        sweep(
            Array.from({ length: 33 }, (_, i) => {
                const a = (i / 32) * Math.PI * 2;
                return [Math.sin(a) * 0.38, NECK - 0.32 + Math.sin(a * 8) * 0.06, Math.cos(a) * 0.38];
            }),
            () => 0.1,
            () => m.gown[1],
            { steps: 64, sides: 7, wood: 0, rough: 0.95, flat: 0.7 }
        ),
        chest
    );
    const sleeves: Bone[] = [];
    for (let i = 0; i < 2; i++) {
        const b = p.bone(null);
        p.hang(
            sweep(
                [
                    [0, 0, 0],
                    [0, 0, 0.5],
                    [0, 0, 1]
                ],
                k => 0.17 + 0.08 * k + 0.02 * Math.sin(k * 20),
                k => (k > 0.86 ? m.gown[1] : m.gown[0]),
                { steps: 12, sides: 12, wood: 0, rough: 0.95 }
            ),
            b
        );
        sleeves.push(b);
    }
    const L = hand(
            p,
            p.root,
            1,
            m.skin === "#ece7da" ? "#d8d2c4" : m.skin,
            mixHex(m.skin, "#ffffff", 0.35),
            cell
        ),
        R = hand(
            p,
            p.root,
            -1,
            m.skin === "#ece7da" ? "#d8d2c4" : m.skin,
            mixHex(m.skin, "#ffffff", 0.35),
            cell
        );

    // The little stage: a sill with six bulbs and a striped valance.
    const sill = new Block(0.5)
        .glue(box(0, SILL.y, SILL.z, 1.36, 0.075, 0.13, 0.04), "#7a3a1c")
        .glue(both(ball(1.4, SILL.y, SILL.z, 0.13)), "#e2b23a", 0.02, 0.25);
    p.hang(sill.carve({ cell: 0.07 }), p.root);
    for (let i = 0; i < 9; i++) {
        const x = (i - 4) * 0.29;
        const b = new Block(0.95)
            .glue(
                box(x, SILL.y - 0.16, SILL.z + 0.09, 0.146, 0.13, 0.035, 0.03),
                i % 2 ? m.gown[1] : m.gown[0]
            )
            .glue(
                ball(x, SILL.y - 0.27, SILL.z + 0.09, 0.14, 0.12, 0.035),
                i % 2 ? m.gown[1] : m.gown[0],
                0.03
            );
        p.hang(b.carve({ cell: 0.06, chisel: 0, wood: 0 }), p.root);
    }
    const lit: Bone[] = [],
        out: Bone[] = [];
    const socket = plain(new SphereGeometry(0.085, 10, 6), "#c9962a", { rough: 0.3 });
    for (let i = 0; i < 6; i++) {
        const x = (i - 2.5) * 0.43,
            y = SILL.y + 0.1;
        p.hang(place(copy(socket), x, y, SILL.z), p.root);
        const a = p.bone(null, x, y + 0.15, SILL.z),
            b = p.bone(null, x, y + 0.12, SILL.z);
        p.hang(
            place(
                plain(new SphereGeometry(0.15, 14, 11), "#ff9e2c", { wood: -1.05 }),
                0,
                0,
                0,
                0,
                0,
                0,
                [1, 1.12, 1]
            ),
            a
        );
        // What is left: a jagged stump of glass.
        p.hang(
            place(
                plain(
                    new SphereGeometry(0.11, 7, 4, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.5),
                    "#3a3230",
                    { rough: 0.15 }
                ),
                0,
                0,
                0
            ),
            b
        );
        lit.push(a);
        out.push(b);
    }

    // The bare hand. It has kept its two glass eyes.
    const flesh = "#e6a583",
        bare = p.bone(null, 0, 0.2, 0),
        fist = p.bone(bare, 0, 1.0, 0),
        fingers = p.bone(fist, 0, 0.42, 0.18),
        tips = p.bone(fingers, 0, 0, 0.42),
        thumb = p.bone(fist, 0, 0.12, 0.12);
    const fo = { cell: cell * 0.95, chisel: 0, wood: 0 };
    p.hang(
        new Block(0.55)
            .glue(limb([0, -1.0, -0.05], [0, 0, 0], 0.27, 0.2), flesh)
            .paint(box(0, -0.72, 0, 1, 0.42, 1), "#f2ead8", 0.02)
            .paint(box(0, -0.38, 0, 1, 0.05, 1), m.gown[0], 0.02)
            .carve(fo),
        fist
    );
    p.hang(
        new Block(0.5)
            .glue(ball(0, 0.22, 0.02, 0.36, 0.34, 0.24), flesh)
            .glue(both(ball(0.12, 0.42, 0.1, 0.12, 0.12, 0.12)), flesh, 0.06)
            .glue(both(ball(0.3, 0.4, 0.07, 0.1, 0.11, 0.11)), flesh, 0.06)
            .carve({ ...fo, cell: 0.05 }),
        fist
    );
    const fr = (n: number, z0: number, r: number, l: number) => {
        const b = new Block(0.5);
        for (let i = 0; i < 4; i++) {
            const x = (i - 1.5) * 0.185,
                e = l * [0.88, 1, 0.97, 0.78][i]!;
            b.glue(limb([x, 0, z0], [x * 0.95, 0, e], r, r * 0.9), flesh, 0.015);
            if (n) b.paint(ball(x * 0.95, 0.06, e + 0.03, 0.055, 0.05, 0.075), "#f6cdb8", 0.02);
        }
        return b
            .paint(box(0, -0.1, 0.35, 0.5, 0.045, 0.6), "#c92a3a", 0.02)
            .carve({ ...fo, cell: 0.05 });
    };
    p.hang(fr(0, 0, 0.105, 0.42), fingers).hang(fr(1, 0, 0.098, 0.34), tips);
    p.hang(
        new Block(0.5)
            .glue(limb([0.05, 0, 0], [0, -0.02, 0.36], 0.15, 0.12), flesh)
            .glue(limb([0, -0.02, 0.36], [-0.02, 0.02, 0.66], 0.12, 0.1), flesh, 0.03)
            .paint(ball(-0.02, 0.14, 0.4, 0.14, 0.07, 0.34), "#c92a3a", 0.02)
            .carve({ ...fo, cell: 0.05 }),
        thumb
    );
    const bf = face(
        p,
        fist,
        { x: 0.18, y: 0.78, z: 0.12, r: 0.185, iris: "#1b1512", p: 0.44, white: "#fffdf5" },
        flesh,
        browBar("#7a4a30", 0.12, 0.03, 0.03),
        [0.18, 1.1, 0.2]
    );

    const mesh: SkinnedMesh = p.build(mat);
    const homes = lit.map(b => b.position.clone());
    const at = new Vector3(),
        to = new Vector3();
    let hatX = 0,
        hatZ = 0,
        vx = 0,
        vz = 0,
        pr = 0,
        pp = 0,
        last = 0;
    const self = {
        mesh,
        root: p.root,
        head,
        lit,
        homes,
        /** 0 = in costume, 1 = the glove hangs over the sill */ limp: 0,
        /** 0 = hidden, 1 = the bare hand is up */ bare: 0,
        lives(n: number) {
            for (let i = 0; i < 6; i++) {
                lit[i]!.position.copy(homes[i]!);
                lit[i]!.scale.setScalar(i < n ? 1 : 0.0001);
                out[i]!.scale.setScalar(i < n ? 0.0001 : 1);
            }
        },
        off(i: number) {
            out[i]!.scale.setScalar(1);
        },
        pose(a: Actor, now: number) {
            const v = a.v,
                dt = clamp(now - last, 0.001, 0.05),
                d = self.limp,
                e = 1 - d,
                sh = v[C.shake]! * 0.024,
                jx = Math.sin(now * 58 + look) * sh;
            last = now;
            // A glove puppet nods with its whole body when it speaks.
            const talk = v[C.jaw]! * Math.sin(now * 17 + look) * 0.05;
            const sq = 1 + v[C.squash]!;
            chest.position.set(
                v[C.lean]! * 0.8 * e + jx + 0.62 * d,
                lerp(CHEST + v[C.lift]! * 0.9 + (sq - 1) * 0.9 + talk, 0.5, d),
                lerp(v[C.bow]! * 0.75, 0.72, d)
            );
            chest.rotation.set(
                lerp(v[C.bow]! * 0.75 + v[C.pitch]! * 0.35, 1.75, d),
                v[C.twist]! * 0.75 * e,
                (-v[C.lean]! * 0.9 + v[C.roll]! * 0.35) * e,
                "YXZ"
            );
            head.scale.setScalar(HS);
            head.position.set(0, NECK, 0);
            head.rotation.set(
                lerp(v[C.pitch]! * 0.75, 1.0, d),
                (v[C.yaw]! + v[C.twist]! * 0.25) * e,
                v[C.roll]! * 0.8 * e + jx + Math.sin(now * 1.3) * 0.06 * d,
                "YXZ"
            );
            jaw.rotation.x = lerp(Math.max(-0.02, v[C.jaw]!) * 0.5, 0.25, d);
            if (d < 0.5) poseFace(f, v, m.eye.r);
            else {
                // Nobody home: eyes stay open and look nowhere.
                for (let i = 0; i < 2; i++) {
                    f.eyes[i]!.rotation.set(i ? -0.35 : 0.3, i ? 0.4 : -0.4, 0);
                    f.upper[i]!.rotation.x = -0.35;
                    f.lower[i]!.rotation.x = 0.62;
                }
            }
            if (hat) {
                // Loose hats swing after the head.
                const ar = (v[C.roll]! - pr) / dt,
                    ap = (v[C.pitch]! + v[C.lift]! * 1.5 - pp) / dt;
                pr = v[C.roll]!;
                pp = v[C.pitch]! + v[C.lift]! * 1.5;
                vz += (-hatZ * 130 - vz * 7 - clamp(ar, -6, 6) * 11) * dt;
                vx += (-hatX * 130 - vx * 7 - clamp(ap, -6, 6) * 11) * dt;
                hatZ = clamp(hatZ + vz * dt, -0.4, 0.4);
                hatX = clamp(hatX + vx * dt, -0.4, 0.4);
                hat.rotation.set(hatX * 0.6, 0, hatZ * 0.8);
                const startled = Math.max(0, v[C.lidL]! - 1.15);
                hat.position.y = m.hat!.at[1] + startled * 0.7;
            }
            // Hands on the ends of the sleeves.
            const yaw = v[C.yaw]! + v[C.twist]!,
                cz = m.eye.z * HS + 0.42,
                cy = chest.position.y + NECK + m.eye.y * HS - 0.36 - v[C.pitch]! * 0.6;
            for (let i = 0; i < 2; i++) {
                const s = i ? -1 : 1,
                    h = i ? R : L,
                    ex = s * (m.eye.x * HS + 0.02);
                poseHand(
                    h,
                    v,
                    i ? C.handR : C.handL,
                    ex * Math.cos(yaw) + cz * Math.sin(yaw) + v[C.lean]!,
                    cy,
                    cz * Math.cos(yaw) - ex * Math.sin(yaw) + v[C.bow]! * 1.2
                );
                const w = h.wrist;
                w.position.x *= 0.92;
                w.position.y += 0.34 * (1 - v[(i ? C.handR : C.handL) + 8]!);
                const tw =
                    smooth(Math.abs(v[C.twist]!), 0.45, 1.1) *
                    (v[C.twist]! + v[C.yaw]! * 0.8) *
                    (1 - v[(i ? C.handR : C.handL) + 8]!);
                if (tw) {
                    const x = w.position.x,
                        z = w.position.z;
                    w.position.x = x * Math.cos(tw) + z * Math.sin(tw);
                    w.position.z = z * Math.cos(tw) - x * Math.sin(tw);
                    w.rotation.y += tw;
                }
                if (d > 0) {
                    w.position.lerp(at.set(0.62 + s * 0.6, 0.05, 1.3), d);
                    w.rotation.x = lerp(w.rotation.x, 1.4, d);
                }
                w.scale.setScalar(0.82);
                const b = sleeves[i]!;
                chest.updateMatrix();
                at.set(s * 0.2, 0.12, 0.05).applyMatrix4(chest.matrix);
                to.set(0, 0, -0.06).applyQuaternion(w.quaternion).add(w.position);
                b.position.copy(at);
                const len = at.distanceTo(to);
                to.sub(at);
                b.rotation.set(
                    -Math.asin(clamp(to.y / Math.max(0.01, len), -1, 1)),
                    Math.atan2(to.x, to.z),
                    0,
                    "YXZ"
                );
                b.scale.set(1, 1, Math.max(0.05, len));
            }
            // The hand that was in there all along talks with thumb and fingers.
            const b = self.bare;
            bare.scale.setScalar(Math.max(0.0001, b * 1.12));
            bare.position.set(
                v[C.lean]! * 0.6 - 0.05,
                lerp(-1.6, 0.05, b) + v[C.lift]! * 0.8,
                -0.12 + v[C.bow]! * 0.3
            );
            bare.rotation.set(v[C.bow]! * 0.5, 0, -v[C.lean]! * 0.8);
            fist.rotation.set(
                v[C.pitch]! * 0.45 + 0.05,
                v[C.yaw]! + v[C.twist]!,
                v[C.roll]! * 1.2,
                "YXZ"
            );
            const o = clamp(v[C.jaw]!, 0, 1.2) + Math.max(0, v[C.handR + 6]! - 0.5) * 0.2,
                pt = Math.max(v[C.handL + 7]!, v[C.handR + 7]!);
            fingers.rotation.x = -0.04 - o * 0.24 - pt * 0.2 - v[C.brow]! * 0.12;
            tips.rotation.x = 0.2 - o * 0.2 - v[C.smile]! * 0.1;
            thumb.rotation.x = 0.1 + o * 0.75;
            if (b > 0) poseFace(bf, v, 0.185);
        }
    };
    self.lives(6);
    return self;
}
export type Kasperl = ReturnType<typeof kasperl>;
