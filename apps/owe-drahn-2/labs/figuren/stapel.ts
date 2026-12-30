/**
 * Take B, "Kegelclub": lacquered stacking toys. Six rings and a head with a painted face, nothing else.
 * Height is life: every owe drahn knocks a ring out from under them.
 */
import { SphereGeometry, type Bone, type SkinnedMesh } from "three";
import { C, clamp, type Actor } from "./actor.ts";
import {
    ball,
    Block,
    both,
    box,
    dice,
    ink,
    lathe,
    limb,
    mixHex,
    place,
    plain,
    Puppet,
    sweep,
    woodMaterial,
    type Part
} from "./kit.ts";

export const RING = 0.285;
const R = 0.68;

interface Toy {
    skin: string;
    /** head of revolution, [radius, height] */ head: number[][];
    rings: [string, string, string];
    /** ring outline: 0 round, 1 sharp, 2 barrel, 3 scalloped */ cut: number;
    eye: number[];
    mouth: number[];
    hatY: number;
    hat(cell: number): Part[];
    /** how far the hat slides down when it cannot look */ hide: number;
    extra?(p: Puppet, head: Bone): void;
}
const egg = (rx: number, h: number, pinch = 0): number[][] =>
    Array.from({ length: 17 }, (_, i) => {
        const a = (i / 16) * Math.PI - Math.PI / 2;
        return [Math.max(0, Math.cos(a)) * rx * (1 - pinch * Math.sin(a)), h + Math.sin(a) * h];
    });
const lac = { chisel: 0, wood: 1 };
const TOYS: Toy[] = [
    // 0 the garden gnome
    {
        skin: "#efbd8c",
        head: egg(R, 0.6),
        rings: ["#d11d0c", "#e9cf98", "#8c1009"],
        cut: 0,
        eye: [0.226, 0.76, 0.171, 0.222],
        mouth: [0.37, 0.24],
        hatY: 1.01,
        hide: 0.46,
        hat: cell => [
            new Block(0.3)
                .glue(
                    lathe([
                        [0, -0.12],
                        [0.66, -0.12],
                        [0.7, 0],
                        [0.62, 0.12],
                        [0.36, 0.62],
                        [0.12, 1.12],
                        [0, 1.2]
                    ]),
                    "#dd3520"
                )
                .glue(limb([0, 1.02, 0], [0.18, 1.28, 0.02], 0.15, 0.09), "#dd3520", 0.1)
                .glue(ball(0.24, 1.36, 0.02, 0.15), "#f3e6c6", 0.02)
                .paint(box(0, -0.02, 0, 1, 0.1, 1), "#f3e6c6", 0.02)
                .carve({ cell, ...lac })
        ],
        extra(p, h) {
            p.hang(
                place(plain(new SphereGeometry(0.1, 14, 10), "#e2705a", { rough: 0.25 }), 0, 0.55, 0.7),
                h
            );
        }
    },
    // 1 the pepper mill: its crank spins when it panics
    {
        skin: "#2f8fd6",
        head: egg(0.6, 0.66, -0.12),
        rings: ["#157fd0", "#e3cfa0", "#0e3f6b"],
        cut: 2,
        eye: [0.209, 0.82, 0.191, 0.254],
        mouth: [0.37, 0.18],
        hatY: 1.21,
        hide: 0.48,
        hat: cell => [
            new Block(0.22)
                .glue(
                    lathe([
                        [0, -0.1],
                        [0.58, -0.1],
                        [0.6, 0.02],
                        [0.5, 0.2],
                        [0.24, 0.34],
                        [0, 0.36]
                    ]),
                    "#d9a63a"
                )
                .glue(limb([0, 0.3, 0], [0, 0.5, 0], 0.07), "#b07c1e", 0.02)
                .glue(limb([0, 0.5, 0], [0.62, 0.56, 0], 0.06), "#b07c1e", 0.02)
                .glue(limb([0.62, 0.56, 0], [0.62, 0.7, 0], 0.05), "#b07c1e", 0.02)
                .glue(ball(0.62, 0.84, 0, 0.16, 0.19, 0.16), "#d8361f", 0.02)
                .carve({ cell, ...lac, wood: 0 })
        ]
    },
    // 2 the king
    {
        skin: "#f6b821",
        head: egg(0.72, 0.56),
        rings: ["#f2ae16", "#efd9a4", "#c2410f"],
        cut: 1,
        eye: [0.249, 0.7, 0.159, 0.203],
        mouth: [0.34, 0.288],
        hatY: 1.05,
        hide: 0.44,
        hat: cell => {
            const b = new Block(0.2).glue(
                lathe([
                    [0.44, -0.14],
                    [0.6, -0.14],
                    [0.68, 0.22],
                    [0.58, 0.24],
                    [0.5, -0.02]
                ]),
                "#e2a512"
            );
            for (let i = 0; i < 5; i++) {
                const a = (i / 5) * Math.PI * 2 + 0.3,
                    x = Math.sin(a),
                    z = Math.cos(a);
                b.glue(
                    limb([x * 0.62, 0.16, z * 0.62], [x * 0.74, 0.52, z * 0.74], 0.14, 0.045),
                    "#e2a512",
                    0.05
                );
                b.glue(ball(x * 0.76, 0.6, z * 0.76, 0.1), i % 2 ? "#d8361f" : "#1f74c4", 0.02);
            }
            return [b.carve({ cell, ...lac, wood: 0 })];
        }
    },
    // 3 the undertaker
    {
        skin: "#c9b5e6",
        head: egg(0.56, 0.68),
        rings: ["#5a2bd0", "#cdb8ec", "#26155c"],
        cut: 2,
        eye: [0.192, 0.82, 0.146, 0.191],
        mouth: [0.39, 0.204],
        hatY: 1.15,
        hide: 0.43,
        hat: cell => [
            new Block(0.28)
                .glue(
                    lathe([
                        [0, -0.06],
                        [0.8, 0.0],
                        [0.81, 0.06],
                        [0.56, 0.07],
                        [0.5, 0.5],
                        [0.6, 0.98],
                        [0.54, 1.04],
                        [0, 1.0]
                    ]),
                    "#33206e"
                )
                .paint(box(0, 0.17, 0, 1, 0.09, 1), "#c93a5e", 0.02)
                .carve({ cell, ...lac })
        ]
    },
    // 4 the acorn
    {
        skin: "#7cbf4e",
        head: egg(0.64, 0.64, 0.1),
        rings: ["#2f9e5e", "#d5dc96", "#0f4a2d"],
        cut: 0,
        eye: [0.215, 0.74, 0.178, 0.191],
        mouth: [0.35, 0.228],
        hatY: 1.01,
        hide: 0.43,
        hat: cell => {
            const b = new Block(0.6).glue(
                lathe([
                    [0, -0.1],
                    [0.72, -0.12],
                    [0.8, -0.02],
                    [0.72, 0.24],
                    [0.4, 0.46],
                    [0, 0.52]
                ]),
                "#7d4f22"
            );
            for (let row = 0; row < 4; row++)
                for (let i = 0; i < 14 - row * 2; i++) {
                    const a = ((i + (row % 2) / 2) / (14 - row * 2)) * Math.PI * 2,
                        q = [0.79, 0.74, 0.58, 0.34][row]!;
                    b.glue(
                        ball(Math.sin(a) * q, [0.0, 0.16, 0.32, 0.44][row]!, Math.cos(a) * q, 0.1),
                        "#94622d",
                        0.03
                    );
                }
            b.glue(limb([0, 0.44, 0], [0.1, 0.78, 0], 0.075, 0.09), "#5c3816", 0.05);
            const leaf = new Block(0.4)
                .glue(ball(0, 0.36, 0, 0.2, 0.38, 0.05), "#3fae4a", 0.05)
                .paint(limb([0, 0, 0.05], [0, 0.66, 0.05], 0.02), "#c8e88a", 0.02)
                .carve({ cell, ...lac, wood: 0 });
            return [b.carve({ cell, ...lac }), place(leaf, 0.12, 0.7, 0, 0, 0, -1.0)];
        }
    },
    // 5 the mouse: folds its ears over its eyes
    {
        skin: "#ff8fb5",
        head: egg(0.7, 0.58),
        rings: ["#f4699b", "#f7cfd6", "#a81f56"],
        cut: 3,
        eye: [0.237, 0.72, 0.165, 0.216],
        mouth: [0.33, 0.156],
        hatY: 1.01,
        hide: 0.4,
        hat: cell => [
            new Block(0.3)
                .glue(both(ball(0.62, 0.46, -0.1, 0.46, 0.46, 0.13)), "#f4699b")
                .cut(both(ball(0.62, 0.46, 0.1, 0.33, 0.33, 0.13)), "#ffd3df", 0.06, 0.35)
                .glue(both(limb([0.3, 0.02, -0.08], [0.5, 0.2, -0.1], 0.13)), "#f4699b", 0.1)
                .glue(both(ball(0.16, 0.12, 0.3, 0.17, 0.12, 0.08)), "#fff2a8", 0.02)
                .glue(ball(0, 0.12, 0.34, 0.075), "#e5b52e", 0.02)
                .carve({ cell, ...lac })
        ],
        extra(p, h) {
            p.hang(
                place(
                    plain(new SphereGeometry(0.075, 12, 9), "#b83466", { rough: 0.2 }),
                    0,
                    0.52,
                    0.71
                ),
                h
            );
        }
    },
    // 6 the cook
    {
        skin: "#f2dcc0",
        head: egg(0.66, 0.6),
        rings: ["#e6dcc4", "#23262e", "#c9c2ae"],
        cut: 1,
        eye: [0.203, 0.78, 0.152, 0.203],
        mouth: [0.33, 0.228],
        hatY: 1.09,
        hide: 0.46,
        hat: cell => {
            const b = new Block(0.55).glue(
                lathe([
                    [0, -0.12],
                    [0.58, -0.12],
                    [0.56, 0.36],
                    [0, 0.36]
                ]),
                "#f7f3e8"
            );
            for (let i = 0; i < 6; i++) {
                const a = (i / 6) * Math.PI * 2;
                b.glue(
                    ball(Math.sin(a) * 0.42, 0.6, Math.cos(a) * 0.42, 0.36, 0.32, 0.36),
                    "#f7f3e8",
                    0.07
                );
            }
            b.glue(ball(0, 0.78, 0, 0.42, 0.3, 0.42), "#f7f3e8", 0.07).paint(
                box(0, -0.06, 0, 1, 0.05, 1),
                "#3b3f48",
                0.02
            );
            return [b.carve({ cell, ...lac, wood: 0 })];
        },
        extra(p, h) {
            // A thin, vain moustache.
            for (const s of [-1, 1])
                p.hang(
                    sweep(
                        [
                            [0, 0.51, 0.66],
                            [s * 0.16, 0.48, 0.66],
                            [s * 0.32, 0.55, 0.58],
                            [s * 0.36, 0.66, 0.53]
                        ],
                        k => 0.045 * (1 - k * 0.75),
                        () => "#2a1c16",
                        { steps: 10, sides: 7, wood: 0, rough: 0.3 }
                    ),
                    h
                );
        }
    },
    // 7 the hunter
    {
        skin: "#d99a5e",
        head: egg(0.7, 0.6),
        rings: ["#9a5a2a", "#dfc08a", "#22492b"],
        cut: 0,
        eye: [0.226, 0.78, 0.146, 0.178],
        mouth: [0.25, 0.204],
        hatY: 1.07,
        hide: 0.4,
        hat: cell => {
            const hat = new Block(0.6)
                .glue(
                    lathe([
                        [0, -0.08],
                        [0.86, 0.0],
                        [0.87, 0.07],
                        [0.6, 0.08],
                        [0.5, 0.36],
                        [0.34, 0.52],
                        [0, 0.5]
                    ]),
                    "#3d6b43"
                )
                .cut(ball(0, 0.62, 0, 0.12, 0.16, 0.5), "#2c5131", 0.12)
                .paint(box(0, 0.13, 0, 1, 0.06, 1), "#b8342a", 0.02)
                .carve({ cell, ...lac });
            const brush = Array.from({ length: 9 }, (_, i) => {
                const a = (i - 4) * 0.13;
                return place(
                    sweep(
                        [
                            [0, 0, 0],
                            [Math.sin(a) * 0.3, 0.42, 0],
                            [Math.sin(a) * 0.75, 0.82 - Math.abs(a) * 0.2, 0]
                        ],
                        k => 0.03 + 0.035 * k * (1 - k * 0.6),
                        k => (k > 0.72 ? "#f6ecd2" : "#4a2f1c"),
                        { steps: 6, sides: 5, wood: 0, rough: 0.9 }
                    ),
                    -0.5,
                    0.14,
                    -0.05,
                    0,
                    0,
                    0.35
                );
            });
            return [hat, ...brush];
        },
        extra(p, h) {
            p.hang(
                place(plain(new SphereGeometry(0.11, 14, 10), "#c9704a", { rough: 0.3 }), 0, 0.58, 0.7),
                h
            );
            for (const s of [-1, 1])
                p.hang(
                    new Block(0.7)
                        .glue(
                            limb([s * 0.04, 0.42, 0.7], [s * 0.26, 0.4, 0.66], 0.1, 0.085),
                            "#5c3a20",
                            0.05
                        )
                        .glue(
                            limb([s * 0.26, 0.4, 0.66], [s * 0.44, 0.52, 0.56], 0.085, 0.03),
                            "#5c3a20",
                            0.05
                        )
                        .carve({ cell: 0.05, chisel: 0.03, mark: 0.08, wood: 0 }),
                    h
                );
        }
    }
];

function ringPart(r: number, kind: number, c: string, cell: number): Part {
    const h = RING / 2 - 0.006;
    const outline = {
        0: Array.from({ length: 9 }, (_, i) => {
            const a = (i / 8) * Math.PI - Math.PI / 2;
            return [r - h + Math.cos(a) * h, Math.sin(a) * h];
        }),
        1: [
            [r - 0.14, -h],
            [r - 0.02, -0.03],
            [r - 0.02, 0.03],
            [r - 0.14, h]
        ],
        2: [
            [r - 0.05, -h],
            [r, -h + 0.05],
            [r, h - 0.05],
            [r - 0.05, h]
        ],
        3: Array.from({ length: 9 }, (_, i) => {
            const a = (i / 8) * Math.PI - Math.PI / 2;
            return [r - h - 0.03 + Math.cos(a) * h, Math.sin(a) * h];
        })
    }[kind]!;
    const b = new Block(0.24).glue(lathe([[0.24, -h], ...outline, [0.24, h]]), c);
    if (kind === 3)
        for (let i = 0; i < 9; i++) {
            const a = (i / 9) * Math.PI * 2;
            b.glue(ball(Math.sin(a) * (r - 0.1), 0, Math.cos(a) * (r - 0.1), 0.14, h, 0.14), c, 0.05);
        }
    return b.carve({ cell, chisel: 0 });
}

export function stapel(look: number) {
    const m = TOYS[look % 8]!,
        p = new Puppet(),
        cell = 0.058,
        rnd = dice(look + 3);
    const rings: Bone[] = [];
    // Ring 0 is the lowest and widest, and the first to go.
    for (let i = 0; i < 6; i++) {
        const b = p.bone(null, 0, i * RING, 0);
        const r = 0.84 - i * 0.055,
            c = i % 2 ? m.rings[1] : i === 4 ? m.rings[2] : m.rings[0];
        p.hang(ringPart(r, m.cut, c, cell), b);
        rings.push(b);
    }
    const headAt = [0, 6 * RING, 0];
    const head = p.bone(null, 0, headAt[1], 0);
    const lid = mixHex(m.skin, "#5a2a14", 0.22);
    p.hang(new Block(0.3).glue(lathe(m.head), m.skin).carve({ cell, chisel: 0, wood: 2 }), head);
    m.extra?.(p, head);
    const hat = p.bone(head, 0, m.hatY, 0);
    for (const q of m.hat(cell)) p.hang(q, hat);
    const f = ink(headAt, lid, m.eye, m.mouth, 0.66);
    const mesh: SkinnedMesh = p.build(woodMaterial({ bare: "#d8ab6a", worn: 0.42, face: f }));

    const y = new Float32Array(7),
        vy = new Float32Array(7),
        bx = new Float32Array(7),
        bz = new Float32Array(7);
    let last = 0,
        hatV = 0,
        hatY = 0,
        crank = 0;
    const phase = rnd() * 9;
    const self = {
        mesh,
        rings,
        head,
        hat,
        root: p.root,
        count: 6,
        /** Rings and head in the air belong to the death or sacrifice beat. */
        loose: false,
        /** the head lies on the table */ down: 0,
        /** turns the lying head to the camera */ downYaw: 0,
        dizzy: 0,
        lives(n: number) {
            self.count = n;
            for (let i = 0; i < 6; i++) rings[i]!.scale.setScalar(i >= 6 - n ? 1 : 0.0001);
            for (let k = 0; k <= n; k++) {
                y[6 - n + k] = k * RING;
                vy[6 - n + k] = 0;
            }
        },
        /** One ring less at the bottom; everything above falls on its own. */
        drop() {
            self.count--;
        },
        pose(a: Actor, now: number) {
            const v = a.v,
                dt = clamp(now - last, 0, 0.1);
            last = now;
            const g = f.uGaze!.value,
                mo = f.uMood!.value,
                wet = f.uWet!.value;
            const cover = clamp((v[C.handL + 8]! + v[C.handR + 8]!) / 2);
            g.set(
                clamp(v[C.eyeX]! / 0.55, -1, 1),
                clamp(-v[C.eyeY]! / 0.45, -1, 1),
                v[C.lidL]!,
                v[C.lidR]!
            );
            mo.set(
                clamp(v[C.frown]!, -1.2, 1.2),
                clamp(v[C.low]!, 0, 1.1),
                clamp(v[C.jaw]!, 0, 1.25),
                clamp(v[C.smile]!, -1.2, 1.2)
            );
            wet.set(clamp(v[C.sweat]!), a.mood === "sad" ? 1 : 0, self.dizzy, now + phase);

            const n = self.count,
                first = 6 - n,
                L = v[C.lift]!,
                sh = v[C.shake]! * 0.03;
            const h = RING * clamp(1 + v[C.squash]! * 0.9 + Math.min(0, L) * 0.55, 0.45, 1.6);
            // No arms: they point with the whole body.
            const point = Math.max(v[C.handL + 7]!, v[C.handR + 7]!);
            const side = v[C.lean]! * 1.3 + (v[C.handL + 7]! - v[C.handR + 7]!) * 0.22,
                fwd = v[C.bow]! * 1.25 + point * 0.16;
            const steps = Math.max(1, Math.ceil(dt / 0.012)),
                q = dt / steps;
            for (let s = 0; s < steps; s++)
                for (let i = first; i <= 6; i++) {
                    vy[i]! -= 30 * q;
                    y[i]! += vy[i]! * q;
                    const k = i - first,
                        floor = (k ? y[i - 1]! : -h) + h + (k ? Math.max(0, L) * 0.2 : 0);
                    if (y[i]! < floor) {
                        y[i] = floor;
                        vy[i] = Math.max(vy[i]! * -0.22, k ? vy[i - 1]! : 0);
                    }
                }
            let x = 0,
                z = 0;
            for (let i = first; i <= 6; i++) {
                const k = (i - first + 1) / (n + 1),
                    e = 1 - Math.exp(-dt * (26 - k * 15));
                bx[i]! += (side * k - bx[i]!) * e;
                bz[i]! += (fwd * k - bz[i]!) * e;
                const b = i < 6 ? rings[i]! : head;
                x += bx[i]! * RING * 1.15;
                z += bz[i]! * RING * 1.15;
                const jx = Math.sin(now * 57 + i * 2.1) * sh * k;
                if (i < 6) {
                    b.position.set(x + jx, y[i]! + RING / 2, z);
                    b.rotation.set(
                        bz[i]! * 0.9,
                        v[C.twist]! * k + Math.sin(now * 0.6 + i) * 0.05,
                        -bx[i]! * 0.9
                    );
                    const sq = h / RING,
                        w = 1 / Math.sqrt(sq);
                    b.scale.set(w, Math.min(1.12, sq), w);
                } else if (!self.loose) {
                    const d = self.down;
                    b.position.set(x + jx, y[6]!, z);
                    b.rotation.set(
                        v[C.pitch]! * 0.75 + bz[6]! * 0.5,
                        v[C.yaw]! + v[C.twist]!,
                        v[C.roll]! * 1.3 - bx[6]! * 0.7 + jx * 1.5,
                        "YXZ"
                    );
                    const sq = 1 + v[C.squash]! * 1.1;
                    b.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
                    if (d > 0) {
                        // On its side, rolling about to see better.
                        const r =
                            v[C.yaw]! * 0.5 + v[C.roll]! * 1.2 + Math.sin(now * 1.1 + phase) * 0.05;
                        b.position.set(0.6 - r * 0.5, 0.62 + Math.max(0, v[C.squash]!) * 0.6, 0.1);
                        b.rotation.set(
                            -0.22,
                            0.25 +
                                self.downYaw +
                                (v[C.twist]! * 0.8 + v[C.yaw]! * 0.4) * (self.downYaw ? 0.15 : 1),
                            1.28 - r * 0.7,
                            "YXZ"
                        );
                    }
                }
            }
            // The hat has a life of its own: pops up when startled, comes down over the eyes in fear.
            const want =
                -cover * m.hide +
                Math.max(0, v[C.lidL]! - 1.15) * 0.5 +
                Math.max(0, v[C.squash]!) * 0.5;
            hatV += ((want - hatY) * 320 - hatV * 17) * Math.min(dt, 0.03);
            hatY = clamp(hatY + hatV * Math.min(dt, 0.03), -m.hide * 1.15, 0.6);
            hat.position.set(0, m.hatY + hatY * (1 - cover * 0.45), cover * 0.2);
            hat.rotation.set(cover * 0.52, 0, v[C.roll]! * -0.12 + hatY * 0.1);
            if (look === 1) {
                crank +=
                    dt *
                    (a.fear * a.fear * 16 +
                        (a.mood === "laugh" || a.mood === "gloat" ? 12 : 0) +
                        v[C.jaw]! * 2);
                hat.rotation.y = crank;
            }
        }
    };
    self.lives(6);
    return self;
}
export type Stapel = ReturnType<typeof stapel>;
