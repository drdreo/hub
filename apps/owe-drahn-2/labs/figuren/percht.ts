/**
 * Take A, "Perchten": big carved carnival masks with six of something growing on top. Burn a life and one is
 * snapped off. Die and the mask falls: behind it was only ever a very small wooden person.
 */
import { Bone, SphereGeometry, type MeshStandardMaterial, type SkinnedMesh } from "three";
import { C, clamp, lerp, smooth, type Actor } from "./actor.ts";
import {
    ball,
    Block,
    coarse,
    both,
    box,
    copy,
    dice,
    limb,
    mixHex,
    place,
    plain,
    Puppet,
    sweep,
    turn,
    type Part
} from "./kit.ts";

export interface EyeSpec {
    x: number;
    y: number;
    z: number;
    r: number;
    iris: string;
    white?: string;
    /** pupil size */ p?: number;
}
export interface FaceBones {
    eyes: Bone[];
    upper: Bone[];
    lower: Bone[];
    brows: Bone[];
    glints: Bone[];
    browY: number;
}
/** Glass eyes with lids and brows. Shared by every take with a carved face. */
export function face(
    p: Puppet,
    head: Bone,
    e: EyeSpec,
    lid: string,
    brow: Part | null,
    browAt: [number, number, number]
): FaceBones {
    const out: FaceBones = { eyes: [], upper: [], lower: [], brows: [], glints: [], browY: browAt[1] };
    const q = (n: number) => Math.round(n / coarse.k);
    const r = e.r,
        cap = (R: number, a: number, c: string) =>
            place(
                plain(new SphereGeometry(R, q(20), q(6), 0, Math.PI * 2, 0, a), c, { rough: 0.12 }),
                0,
                0,
                0,
                Math.PI / 2
            );
    for (const s of [1, -1]) {
        const eye = p.bone(head, e.x * s, e.y, e.z);
        p.hang(plain(new SphereGeometry(r, q(22), q(16)), e.white ?? "#f7f0dc", { rough: 0.14 }), eye);
        const pu = e.p ?? 0.3;
        p.hang(cap(r * 1.015, pu * 1.85, mixHex(e.iris, "#120a06", 0.55)), eye);
        p.hang(cap(r * 1.025, pu * 1.65, e.iris), eye);
        p.hang(cap(r * 1.035, pu, "#0b0706"), eye);
        out.eyes.push(eye);
        // A painted glint that stays put while the eye rolls is what makes it look alive.
        const glint = p.bone(head, e.x * s, e.y, e.z);
        out.glints.push(glint);
        p.hang(
            place(
                plain(new SphereGeometry(r * 0.17, 8, 6), "#fff", { wood: -1 }),
                -r * 0.3,
                r * 0.4,
                r * 0.89
            ),
            glint
        );
        const lids = (y: number) => {
            const b = p.bone(head, e.x * s, e.y, e.z);
            const g = plain(
                new SphereGeometry(r * 1.13, q(20), q(8), 0, Math.PI * 2, 0, Math.PI / 2),
                lid,
                {
                    rough: 0.55,
                    wood: 1,
                    wear: 0.12
                }
            );
            const rim = place(
                sweep(
                    Array.from({ length: 13 }, (_, i) => [
                        Math.cos((i / 12) * Math.PI) * r * 1.11,
                        0,
                        Math.sin((i / 12) * Math.PI) * r * 1.11
                    ]),
                    () => r * 0.1,
                    () => mixHex(lid, "#1a0a05", 0.45),
                    { steps: 14, sides: 6 }
                ),
                0,
                0,
                0
            );
            p.hang(place(g, 0, 0, 0, 0, 0, 0, [1, y, 1]), b).hang(rim, b);
            return b;
        };
        out.upper.push(lids(1));
        out.lower.push(lids(-1));
        const br = p.bone(head, browAt[0] * s, browAt[1], browAt[2]);
        if (brow) p.hang(s > 0 ? copy(brow) : place(copy(brow), 0, 0, 0, 0, 0, 0, [-1, 1, 1]), br);
        out.brows.push(br);
    }
    return out;
}
export function poseFace(f: FaceBones, v: Float32Array, r: number) {
    const fr = v[C.frown]!;
    for (let i = 0; i < 2; i++) {
        const s = i ? -1 : 1,
            open = Math.max(-0.05, i ? v[C.lidR]! : v[C.lidL]!);
        f.eyes[i]!.rotation.set(v[C.eyeY]!, v[C.eyeX]!, 0);
        f.glints[i]!.scale.setScalar(Math.max(0.0001, clamp(open * 3 - 1)));
        const u = f.upper[i]!,
            l = f.lower[i]!;
        u.rotation.set(lerp(0.62, -0.62, open), 0, s * clamp(fr, -1, 1) * 0.42 * clamp(open + 0.2));
        l.rotation.set(lerp(0.62, -0.05, clamp(v[C.low]! + Math.max(0, v[C.smile]!) * 0.18)), 0, 0);
        const b = f.brows[i]!;
        b.position.y = f.browY + v[C.brow]! * r * 0.75 + (open - 1) * r * 0.32;
        b.rotation.z = s * fr * 0.42;
    }
}

/** A hand: palm, curling fingers, pointing finger. Points along +z, palm down. */
export function hand(
    p: Puppet,
    parent: Bone,
    side: number,
    c: string,
    nail: string,
    cell: number,
    wood = 1
) {
    const wrist = p.bone(parent),
        m = (q: Part) => (side > 0 ? q : place(q, 0, 0, 0, 0, 0, 0, [-1, 1, 1]));
    const o = { cell: cell * 0.8, chisel: wood ? 0.008 : 0, mark: 0.14, wood };
    p.hang(
        m(
            new Block(0.6)
                .glue(ball(0, 0, 0.16, 0.24, 0.13, 0.22), c)
                .glue(limb([-0.16, 0, 0.12], [-0.33, 0.02, 0.34], 0.085, 0.07), c, 0.08)
                .glue(limb([0, 0, -0.12], [0, 0, 0.05], 0.14, 0.17), c, 0.1)
                .carve(o)
        ),
        wrist
    );
    const fingers = p.bone(wrist, 0, 0, 0.33),
        index = p.bone(wrist, -0.13 * side, 0, 0.33);
    p.hang(
        m(
            new Block(0.6)
                .glue(limb([0.02, 0, 0], [0.03, -0.02, 0.3], 0.085, 0.07), c, 0.02)
                .glue(limb([0.17, 0, -0.03], [0.21, -0.03, 0.22], 0.08, 0.065), c, 0.02)
                .paint(ball(0.03, 0.05, 0.36, 0.05, 0.05, 0.08), nail)
                .paint(ball(0.21, 0.04, 0.28, 0.05, 0.05, 0.07), nail)
                .carve(o)
        ),
        fingers
    );
    p.hang(
        m(
            new Block(0.6)
                .glue(limb([0, 0, 0], [-0.01, -0.01, 0.32], 0.085, 0.072), c, 0.02)
                .paint(ball(-0.01, 0.06, 0.38, 0.05, 0.05, 0.08), nail)
                .carve(o)
        ),
        index
    );
    return { wrist, fingers, index };
}
export type Hand = ReturnType<typeof hand>;
/** `cover` = x y z of the eye in the space of the hand's parent. */
export function poseHand(h: Hand, v: Float32Array, o: number, cx: number, cy: number, cz: number) {
    const c = v[o + 8]!,
        w = h.wrist;
    w.position.set(
        lerp(v[o]!, v[o]! + cx, c),
        lerp(v[o + 1]!, v[o + 1]! + cy, c),
        lerp(v[o + 2]!, v[o + 2]! + cz, c)
    );
    w.rotation.set(v[o + 3]!, v[o + 4]!, v[o + 5]!, "YXZ");
    const curl = Math.max(-0.1, v[o + 6]!) * 1.7;
    h.fingers.rotation.x = curl;
    h.index.rotation.x = curl * (1 - clamp(v[o + 7]!));
}

// ---------------------------------------------------------------- the eight

interface Mask {
    skin: string;
    fur: [string, string];
    hands: string;
    nails: string;
    head: Block;
    jaw: Block;
    eye: EyeSpec;
    brow: Part | null;
    browAt: [number, number, number];
    lid: string;
    /** one life, standing on the origin */ life(i: number): Part[];
    /** x y z turn-x turn-z size */ crown(i: number): number[];
    stub: string;
    ear?: { at: [number, number, number]; part: Part };
    more?(p: Puppet, head: Bone, jaw: Bone): void;
    teeth?: [number, number][];
    lower?: [number, number][];
    toothY?: number;
    toothZ?: (x: number) => number;
    tooth?: string;
    cheek?: { at: [number, number, number]; r: number; c: string };
    chisel?: number;
}
const DARK = "#1c0806";

export const arc = (i: number, spread = 0.95, rx = 0.74, ry = 0.84, y0 = 1.0, z = -0.05) => {
    const a = ((i - 2.5) / 2.5) * spread;
    return [Math.sin(a) * rx, y0 + Math.cos(a) * ry, z, 0, -a * 1.0, 1];
};
export const mouthCut = (b: Block, y = 0.5, w = 0.9, z0 = 0.12) =>
    b.cut(box(0, y - 0.45, z0 + 1, w, 0.45, 1, 0.04), "#3a0d0a", 0.05);
export const jawBase = (b: Block) =>
    b
        .cut(box(0, 0.44 + 0.5, 0.3, 1.2, 0.5, 1.6, 0.02), "#6d1a14", 0.04)
        .cut(ball(0, 0.5, 0.42, 0.4, 0.17, 0.42), "#5a120e", 0.05);
export const browBar = (c: string, w = 0.3, r = 0.085, bend = 0.06) =>
    new Block(0.7)
        .glue(limb([-w, -bend, 0.02], [0, bend, 0.04], r * 0.8, r), c, 0.05)
        .glue(limb([0, bend, 0.04], [w, -bend * 0.4, -0.05], r, r * 0.45), c, 0.05)
        .carve({ cell: 0.045, chisel: 0.014, mark: 0.12 });
/** Shaggy tuft hanging down from the origin. */
export const tuft = (len: number, r: number, a: string, b: string, out = 0.12) =>
    sweep(
        [
            [0, 0.05, 0],
            [0, -len * 0.4, out],
            [0, -len, out * 0.4]
        ],
        k => r * (1 - k * k * 0.92),
        k => (k < 0.35 ? a : b),
        { steps: 4, sides: 5, wood: 0, rough: 0.95, flat: 0.5 }
    );

const MASKS: ((q: number) => Mask)[] = [
    // 0 The Red One: a goat devil, all chin and nose.
    q => {
        const c = "#d8301a",
            d = "#8e130c";
        const head = new Block(0.5)
            .glue(ball(0, 1.02, 0, 0.8, 0.92, 0.76), c)
            .glue(both(limb([0.1, 1.3, 0.72], [0.62, 1.5, 0.42], 0.15, 0.12)), c, 0.14)
            .glue(both(ball(0.52, 0.8, 0.46, 0.28, 0.2, 0.26)), c, 0.16)
            .glue(ball(0, 0.62, 0.55, 0.52, 0.2, 0.42), c, 0.18)
            .glue(limb([0, 1.2, 0.72], [0, 0.9, 1.12], 0.12, 0.17), c, 0.1)
            .glue(limb([0, 0.9, 1.12], [0, 0.68, 1.14], 0.17, 0.1), c, 0.08)
            .glue(both(ball(0.15, 0.8, 0.98, 0.1, 0.09, 0.13)), c, 0.06)
            .cut(both(ball(0.36, 1.12, 0.78, 0.25, 0.22, 0.2)), "#23060a", 0.08);
        mouthCut(head);
        head.paint(both(ball(0.36, 1.12, 0.7, 0.36, 0.33, 0.3)), "#1d0709", 0.08)
            .paint(both(limb([0.72, 0.95, 0.3], [0.5, 0.62, 0.62], 0.035)), "#f1b52c", 0.03)
            .paint(both(limb([0.76, 1.1, 0.24], [0.62, 0.78, 0.55], 0.03)), "#f1b52c", 0.03)
            .paint(box(0, 0.53, 0.8, 0.9, 0.05, 0.7), d, 0.04);
        const jaw = new Block(0.5)
            .glue(ball(0, 0.26, 0.32, 0.6, 0.27, 0.52), c)
            .glue(limb([0, 0.18, 0.62], [0, -0.08, 1.02], 0.26, 0.13), c, 0.16)
            .paint(box(0, 0.42, 0.6, 0.9, 0.06, 0.8), d, 0.04);
        jawBase(jaw).glue(limb([0, 0.42, 0.3], [0, 0.46, 0.85], 0.13, 0.1), "#e8697a", 0.04, 0.3);
        return {
            skin: c,
            fur: ["#2b1a12", "#4a2c1a"],
            hands: "#b02312",
            nails: "#1c0a08",
            head,
            jaw,
            eye: { x: 0.36, y: 1.12, z: 0.7, r: 0.24, iris: "#f2a51d", p: 0.24 },
            brow: browBar("#1b0d0a", 0.34, 0.1),
            browAt: [0.38, 1.43, 0.86],
            lid: d,
            life: i => {
                const s = i < 3 ? 1 : -1,
                    big = i === 0 || i === 5 ? 1 : i === 1 || i === 4 ? 0.85 : 0.72;
                return [
                    sweep(
                        [
                            [0, -0.12, 0],
                            [0, 0.32 * big, -0.05],
                            [s * -0.12 * big, 0.62 * big, -0.02],
                            [s * -0.36 * big, 0.86 * big, 0.12]
                        ],
                        k => 0.165 * (1 - k * 0.86) * (1 + 0.1 * Math.sin(k * 34)),
                        k => mixHex("#e6d3a2", "#2a1a12", smooth(k, 0.3, 0.95)),
                        { steps: 22, sides: 10, rough: 0.35 }
                    )
                ];
            },
            crown: i => arc(i, 0.98),
            stub: "#e6c998",
            ear: {
                at: [0.7, 1.05, -0.05],
                part: new Block(0.6)
                    .glue(limb([0, 0, 0], [0.55, 0.06, -0.05], 0.15, 0.05), c)
                    .cut(limb([0.1, 0.02, 0.14], [0.5, 0.06, 0.06], 0.08, 0.02), d)
                    .carve({ cell: q })
            },
            teeth: [
                [-0.36, 0.2],
                [-0.17, 0.12],
                [0.05, 0.13],
                [0.34, 0.24]
            ],
            lower: [
                [-0.24, 0.17],
                [0.1, 0.1],
                [0.26, 0.13]
            ],
            more(p, _h, jawBone) {
                for (let i = -2; i <= 2; i++)
                    p.hang(
                        place(
                            tuft(0.42, 0.09, "#1b0d0a", "#3a2116", 0.1),
                            i * 0.05,
                            -0.02,
                            0.98 - Math.abs(i) * 0.04,
                            0,
                            0,
                            i * 0.2
                        ),
                        jawBone
                    );
            }
        };
    },
    // 1 Habergeiss: a big owl that is afraid of nearly everything.
    () => {
        const c = "#2b93cf",
            d = "#14507c";
        const head = new Block(0.55)
            .glue(ball(0, 0.98, -0.02, 1.0, 0.86, 0.7), c)
            .glue(both(ball(0.44, 1.0, 0.46, 0.5, 0.5, 0.24)), "#dfe9e6", 0.05)
            .glue(both(limb([0.02, 1.28, 0.74], [0.86, 1.62, 0.34], 0.1, 0.08)), d, 0.08)
            .glue(limb([0, 1.05, 0.68], [0, 0.78, 0.98], 0.14, 0.17), "#f0931e", 0.06, 0.35)
            .glue(limb([0, 0.78, 0.98], [0, 0.52, 1.0], 0.15, 0.04), "#f0931e", 0.05, 0.35)
            .cut(both(ball(0.42, 1.0, 0.8, 0.34, 0.34, 0.2)), "#0d2233", 0.04);
        mouthCut(head, 0.52, 0.6, 0.45);
        for (let i = 0; i < 9; i++) {
            const a = (i / 9) * Math.PI * 2;
            head.paint(
                both(
                    limb(
                        [0.44 + Math.cos(a) * 0.38, 1 + Math.sin(a) * 0.38, 0.6],
                        [0.44 + Math.cos(a) * 0.47, 1 + Math.sin(a) * 0.47, 0.6],
                        0.03
                    )
                ),
                "#7fa6b8",
                0.04
            );
        }
        const jaw = new Block(0.5)
            .glue(ball(0, 0.24, 0.2, 0.62, 0.3, 0.48), c)
            .glue(limb([0, 0.42, 0.6], [0, 0.4, 0.92], 0.13, 0.05), "#d9780f", 0.06, 0.35)
            .cut(limb([0, 0.52, 0.6], [0, 0.5, 0.9], 0.08, 0.03), "#6d1a14", 0.03);
        for (let r = 0; r < 2; r++)
            for (let i = -2; i <= 2; i++)
                jaw.paint(
                    ball(i * 0.22 + r * 0.11 - 0.05, 0.3 - r * 0.2, 0.62, 0.08, 0.06, 0.3),
                    "#dfe9e6",
                    0.03
                );
        return {
            skin: c,
            fur: ["#1d5f8f", "#cfe2e6"],
            hands: "#f0931e",
            nails: "#3a2412",
            head,
            jaw,
            eye: { x: 0.42, y: 1.0, z: 0.6, r: 0.35, iris: "#ffb21a", p: 0.34 },
            brow: null,
            browAt: [0.42, 1.44, 0.8],
            lid: "#1f74a8",
            life: i => [
                sweep(
                    [
                        [0, -0.1, 0],
                        [0, 0.35, -0.04],
                        [(i < 3 ? -1 : 1) * 0.04, 0.8, 0.1]
                    ],
                    k =>
                        0.06 +
                        0.17 * Math.sin(Math.min(1, k * 1.05) * Math.PI) ** 0.8 * (k < 0.6 ? 1 : 1.05),
                    k =>
                        k > 0.72 ? "#f4f1e2" : k > 0.55 ? "#12395a" : k > 0.36 ? "#f4f1e2" : "#2b93cf",
                    { steps: 20, sides: 10, flat: 0.32, rough: 0.6 }
                )
            ],
            crown: i => arc(i, 0.95, 0.86, 0.76),
            stub: "#d8e6ea",
            chisel: 0.03
        };
    },
    // 2 Frau Sonne: far too cheerful.
    () => {
        const c = "#f7b41c",
            d = "#c96a10";
        const head = new Block(0.42)
            .glue(ball(0, 0.98, -0.05, 0.98, 0.98, 0.46), c)
            .glue(ball(0, 1.0, 0.12, 0.8, 0.82, 0.5), "#ffc93a", 0.1)
            .glue(both(ball(0.5, 0.72, 0.4, 0.25, 0.23, 0.22)), "#ffc93a", 0.1)
            .glue(ball(0, 0.88, 0.62, 0.13, 0.15, 0.17), "#ffc93a", 0.1)
            .glue(both(limb([0.14, 1.3, 0.55], [0.55, 1.34, 0.4], 0.07)), "#ffc93a", 0.12)
            .cut(both(ball(0.32, 1.1, 0.68, 0.22, 0.2, 0.14)), "#8a3c08", 0.06);
        mouthCut(head, 0.5, 0.42, 0.2);
        head.paint(both(ball(0.53, 0.72, 0.55, 0.2, 0.19, 0.3)), "#e8452a", 0.14)
            .paint(ball(0, 0.86, 0.78, 0.1, 0.1, 0.08), "#e8452a", 0.1)
            .paint(box(0, 0.53, 0.8, 0.4, 0.045, 0.7), "#b3261a", 0.03);
        const jaw = new Block(0.42)
            .glue(ball(0, 0.26, 0.2, 0.42, 0.24, 0.42), "#ffc93a")
            .glue(ball(0, 0.16, 0.5, 0.2, 0.16, 0.16), "#ffc93a", 0.1)
            .paint(box(0, 0.41, 0.5, 0.42, 0.06, 0.7), "#b3261a", 0.03);
        jawBase(jaw).glue(ball(0, 0.4, 0.36, 0.2, 0.07, 0.24), "#e8697a", 0.04, 0.3);
        return {
            skin: c,
            fur: ["#c98a1a", "#f6dd8a"],
            hands: "#ffc93a",
            nails: "#e8452a",
            head,
            jaw,
            eye: { x: 0.32, y: 1.1, z: 0.56, r: 0.215, iris: "#2f7fae", p: 0.32 },
            brow: browBar("#a04a0c", 0.22, 0.055, 0.07),
            browAt: [0.33, 1.4, 0.64],
            lid: "#f0a215",
            life: i => {
                const s = i % 2 ? 1 : -1;
                return [
                    sweep(
                        [
                            [0, -0.2, 0],
                            [s * 0.09, 0.18, 0],
                            [s * -0.07, 0.48, 0],
                            [s * 0.04, 0.85, 0]
                        ],
                        k => 0.23 * (1 - k) ** 0.85 + 0.012,
                        k => mixHex("#f7a81c", "#e8452a", smooth(k, 0.15, 0.85)),
                        { steps: 18, sides: 8, flat: 0.42, rough: 0.4 }
                    )
                ];
            },
            crown: i => arc(i, 1.32, 0.92, 0.92, 0.98, -0.08),
            stub: d,
            teeth: [
                [-0.09, 0.09],
                [0.09, 0.09]
            ],
            cheek: { at: [0.53, 0.7, 0.5], r: 0.17, c: "#e8452a" }
        };
    },
    // 3 The Hag: lives are hair curlers. She will mention it.
    () => {
        const c = "#b48a86",
            v = "#6a3fd0",
            d = "#3d2290",
            f = "#c79f8f";
        const head = new Block(0.55)
            .glue(ball(0, 1.0, 0.05, 0.66, 0.84, 0.7), f)
            .glue(ball(0, 1.12, -0.14, 0.86, 0.88, 0.72), v, 0.04)
            .glue(both(ball(0.42, 0.78, 0.5, 0.2, 0.16, 0.2)), f, 0.14)
            .glue(both(limb([0.08, 1.3, 0.7], [0.5, 1.38, 0.52], 0.1, 0.08)), f, 0.12)
            .glue(limb([0, 1.18, 0.7], [0, 1.02, 1.26], 0.12, 0.17), f, 0.1)
            .glue(limb([0, 1.02, 1.26], [0, 0.66, 1.4], 0.16, 0.055), f, 0.08)
            .glue(both(ball(0.13, 0.95, 1.06, 0.1, 0.085, 0.13)), f, 0.05)
            .glue(ball(0.13, 1.14, 1.22, 0.065), "#8d4a3f", 0.03)
            .cut(both(ball(0.3, 1.1, 0.82, 0.2, 0.18, 0.18)), "#3c1a2c", 0.08);
        mouthCut(head, 0.52, 0.7, 0.2);
        head.paint(both(ball(0.3, 1.08, 0.7, 0.29, 0.27, 0.3)), "#7a4a86", 0.12)
            .paint(ball(0, 0.9, 1.45, 0.12, 0.2, 0.12), "#c0463c", 0.14)
            .paint(box(0, 0.54, 0.8, 0.5, 0.04, 0.7), "#8a1c3a", 0.03);
        for (let i = 0; i < 26; i++) {
            const a = i * 2.4,
                y = 0.45 + (i / 26) * 1.5,
                R = Math.sqrt(Math.max(0, 1 - ((y - 1.12) / 0.88) ** 2));
            const z = Math.sin(a) * R * 0.74 - 0.14;
            if (z < 0.3) head.paint(ball(Math.cos(a) * R * 0.86, y, z, 0.075), "#f3e3b0", 0.03);
        }
        const jaw = new Block(0.55)
            .glue(ball(0, 0.28, 0.3, 0.46, 0.24, 0.46), f)
            .glue(limb([0, 0.22, 0.6], [0, 0.1, 1.02], 0.2, 0.14), f, 0.12)
            .glue(limb([0, 0.1, 1.02], [0, 0.26, 1.24], 0.14, 0.09), f, 0.08)
            .paint(box(0, 0.42, 0.5, 0.5, 0.045, 0.6), "#8a1c3a", 0.03)
            .glue(both(limb([0.42, 0.42, 0.02], [0.1, 0.0, 0.32], 0.12)), v, 0.03);
        jawBase(jaw).glue(ball(0, -0.04, 0.42, 0.16, 0.13, 0.12), v, 0.05);
        return {
            skin: c,
            fur: [d, "#8b66e0"],
            hands: f,
            nails: "#c22f55",
            head,
            jaw,
            eye: { x: 0.3, y: 1.1, z: 0.66, r: 0.2, iris: "#63b04a", p: 0.22 },
            brow: browBar("#4d4550", 0.24, 0.07, 0.05),
            browAt: [0.3, 1.36, 0.8],
            lid: "#8d5f95",
            life: () => {
                const roll = new Block(0.5).glue(
                    turn(limb([0, 0, -0.26], [0, 0, 0.26], 0.2), [0, 0, 0], 0, 0, 0),
                    "#8d8794",
                    0.02
                );
                return [
                    place(roll.carve({ cell: 0.06, chisel: 0.02, mark: 0.1 }), 0, 0.12, 0.06),
                    ...[-0.32, 0.32].map(z =>
                        place(
                            sweep(
                                Array.from({ length: 13 }, (_, k) => [
                                    Math.cos((k / 6) * Math.PI) * 0.17,
                                    Math.sin((k / 6) * Math.PI) * 0.17,
                                    0
                                ]),
                                () => 0.065,
                                () => "#ff8fb8",
                                { steps: 18, sides: 7, wood: 0, rough: 0.3 }
                            ),
                            0,
                            0.12,
                            z + 0.06
                        )
                    )
                ];
            },
            crown: i => arc(i, 1.08, 0.86, 0.84, 1.1, 0.08),
            stub: "#8d8794",
            teeth: [[0.14, 0.2]],
            lower: [[-0.13, 0.15]],
            more(p, h) {
                for (const s of [-1, 1])
                    for (let i = 0; i < 3; i++)
                        p.hang(
                            place(
                                tuft(0.4, 0.06, "#8d8794", "#b9b3bd", 0.05),
                                s * (0.48 + i * 0.06),
                                1.05 - i * 0.12,
                                0.5 - i * 0.12,
                                0,
                                0,
                                s * 0.25
                            ),
                            h
                        );
            }
        };
    },
    // 4 The Wild Man: mostly tree. Slow to notice things.
    () => {
        const c = "#4f8f4d",
            b = "#6d5a34",
            d = "#2c5a34";
        const head = new Block(0.8)
            .glue(ball(0, 1.0, -0.02, 0.84, 1.0, 0.74), b)
            .glue(both(limb([0.12, 1.32, 0.68], [0.66, 1.3, 0.46], 0.17, 0.13)), b, 0.1)
            .glue(both(ball(0.5, 0.82, 0.48, 0.25, 0.24, 0.22)), b, 0.12)
            .glue(limb([0, 1.05, 0.66], [0.1, 0.92, 1.28], 0.16, 0.12), b, 0.08)
            .glue(limb([0.06, 0.98, 1.0], [0.3, 1.16, 1.18], 0.06, 0.04), b, 0.05)
            .paint(ball(0.115, 0.9, 1.4, 0.11, 0.11, 0.05), "#e6c98e", 0.02)
            .cut(both(ball(0.36, 1.1, 0.8, 0.24, 0.2, 0.18)), "#1a1207", 0.06)
            .glue(ball(0, 1.72, -0.12, 0.72, 0.32, 0.6), c, 0.06)
            .glue(both(ball(0.62, 1.42, -0.1, 0.3, 0.34, 0.5)), c, 0.08)
            .cut(ball(-0.42, 1.52, 0.6, 0.09, 0.11, 0.2), "#1a1207", 0.04);
        mouthCut(head, 0.54, 0.7, 0.2);
        const jaw = new Block(0.8)
            .glue(ball(0, 0.26, 0.28, 0.56, 0.26, 0.5), b)
            .glue(ball(0, 0.12, 0.45, 0.42, 0.24, 0.3), c, 0.06);
        jawBase(jaw);
        return {
            skin: b,
            fur: [d, "#7fb45c"],
            hands: b,
            nails: c,
            head,
            jaw,
            eye: { x: 0.36, y: 1.1, z: 0.64, r: 0.235, iris: "#7a5a22", p: 0.36, white: "#f3e9c4" },
            brow: new Block(0.9)
                .glue(limb([-0.3, -0.05, 0.02], [0.05, 0.05, 0.04], 0.12, 0.15), c, 0.06)
                .glue(limb([0.05, 0.05, 0.04], [0.36, -0.08, -0.06], 0.15, 0.07), c, 0.06)
                .carve({ cell: 0.05, chisel: 0.05, mark: 0.11, wood: 0 }),
            browAt: [0.38, 1.4, 0.82],
            lid: "#5a4a2a",
            life: i => {
                const s = [1, 0.8, 1.1, 0.9, 1.15, 0.85][i]!;
                const cap = new Block(0.3)
                    .glue(ball(0, 0.4, 0, 0.27, 0.21, 0.27), "#e2321d")
                    .cut(box(0, 0.12, 0, 0.5, 0.22, 0.5), "#f2e6c8", 0.04);
                for (let k = 0; k < 7; k++) {
                    const a = k * 2.4,
                        r = k === 0 ? 0 : 0.12 + 0.1 * (k % 2);
                    cap.paint(
                        ball(Math.cos(a) * r, 0.6 - r * r * 3.2, Math.sin(a) * r, 0.05, 0.08, 0.05),
                        "#fff6e0",
                        0.02
                    );
                }
                return [
                    place(
                        cap.carve({ cell: 0.05, chisel: 0.006, wood: 0 }),
                        0,
                        0,
                        0,
                        0,
                        0,
                        0,
                        s * 1.15
                    ),
                    sweep(
                        [
                            [0, -0.12, 0],
                            [0.03, 0.15, 0],
                            [0, 0.42 * s, 0]
                        ],
                        k => 0.1 - 0.025 * k,
                        () => "#f2e6c8",
                        { steps: 6, sides: 9, wood: 0 }
                    )
                ];
            },
            crown: i => {
                const a = arc(i, 1.0, 0.8, 0.98, 0.98, i % 2 ? -0.12 : 0.06);
                a[4]! *= 0.7;
                return a;
            },
            stub: "#f2e6c8",
            chisel: 0.05,
            teeth: [
                [-0.22, 0.12],
                [0.16, 0.15]
            ],
            tooth: "#d9c08a",
            more(p, _h, j) {
                const r = dice(4);
                for (let row = 0; row < 3; row++)
                    for (let i = 0; i < 8; i++) {
                        const a = ((i - 3.5) / 3.5) * 1.15 + r() * 0.1;
                        p.hang(
                            place(
                                tuft(
                                    0.42 + r() * 0.25 - Math.abs(a) * 0.1,
                                    0.11,
                                    row ? d : c,
                                    row === 1 ? "#8fc268" : c,
                                    0.1
                                ),
                                Math.sin(a) * (0.52 - row * 0.08),
                                0.24 - row * 0.12,
                                0.22 + Math.cos(a) * (0.44 - row * 0.05),
                                0,
                                a,
                                0
                            ),
                            j
                        );
                    }
            }
        };
    },
    // 5 The lucky pig. Every four-leaf clover it burns, it gets less lucky.
    q => {
        const c = "#f58bb0",
            d = "#c94a78",
            l = "#ffb9cd";
        const head = new Block(0.4)
            .glue(ball(0, 0.96, 0, 0.94, 0.84, 0.76), c)
            .glue(both(ball(0.56, 0.7, 0.34, 0.34, 0.3, 0.32)), c, 0.14)
            .glue(limb([0, 0.8, 0.55], [0, 0.78, 1.02], 0.33, 0.29), c, 0.12)
            .cut(box(0, 0.8, 1.9, 0.6, 0.6, 0.66), l, 0.06, 0.4)
            .cut(both(ball(0.12, 0.8, 1.26, 0.065, 0.1, 0.12)), "#7a1f42", 0.03)
            .cut(both(ball(0.38, 1.16, 0.72, 0.2, 0.2, 0.14)), d, 0.08);
        mouthCut(head, 0.46, 0.7, 0.2);
        head.paint(both(ball(0.62, 0.72, 0.6, 0.18, 0.15, 0.24)), "#f0507e", 0.16).paint(
            box(0, 0.49, 0.6, 0.6, 0.035, 0.6),
            d,
            0.03
        );
        const jaw = new Block(0.4)
            .glue(ball(0, 0.22, 0.26, 0.58, 0.26, 0.5), c)
            .glue(ball(0, 0.08, 0.3, 0.44, 0.22, 0.36), c, 0.1);
        jawBase(jaw).glue(ball(0, 0.4, 0.42, 0.2, 0.08, 0.3), "#e2476c", 0.04, 0.3);
        return {
            skin: c,
            fur: ["#e0759c", "#ffd9e2"],
            hands: c,
            nails: d,
            head,
            jaw,
            eye: { x: 0.38, y: 1.16, z: 0.58, r: 0.2, iris: "#3a2a24", p: 0.42 },
            brow: browBar(d, 0.18, 0.05, 0.05),
            browAt: [0.4, 1.44, 0.66],
            lid: "#e8739c",
            life: i => {
                const parts = [
                    sweep(
                        [
                            [0, -0.1, 0],
                            [0.05, 0.2, 0.03],
                            [0, 0.48, 0.02]
                        ],
                        () => 0.042,
                        () => "#3f8f3a",
                        { steps: 6, sides: 7, wood: 0 }
                    )
                ];
                for (let k = 0; k < 4; k++) {
                    const a = (k / 4) * Math.PI * 2 + 0.78 + i * 0.2;
                    const leaf = new Block(0.45)
                        .glue(both(ball(0.07, 0.19, 0, 0.115, 0.13, 0.05)), "#3fae4a", 0.05)
                        .glue(limb([0, 0.03, 0], [0, 0.14, 0], 0.05, 0.09), "#3fae4a", 0.05)
                        .paint(limb([0, 0.04, 0.03], [0, 0.24, 0.03], 0.018), "#bfe67a", 0.02)
                        .carve({ cell: 0.05, chisel: 0, wood: 0 });
                    parts.push(place(leaf, 0, 0.5, 0.04, 0, 0, a, 1.05));
                }
                return parts;
            },
            crown: i => arc(i, 0.98, 0.84, 0.76, 0.98, 0.02),
            stub: "#3f8f3a",
            ear: {
                at: [0.68, 1.36, 0.06],
                part: new Block(0.45)
                    .glue(limb([0, 0, 0], [0.34, 0.12, 0.12], 0.2, 0.18), c, 0.1)
                    .glue(limb([0.34, 0.12, 0.12], [0.52, -0.2, 0.36], 0.18, 0.05), c, 0.1)
                    .cut(limb([0.2, 0.02, 0.26], [0.5, -0.14, 0.42], 0.13, 0.04), "#f0507e", 0.05)
                    .carve({ cell: q })
            },
            teeth: [],
            lower: [
                [-0.3, 0.2],
                [0.3, 0.2]
            ],
            cheek: { at: [0.6, 0.66, 0.42], r: 0.2, c: "#f0507e" }
        };
    },
    // 6 Boandlkramer: Death himself, off duty, with a birthday cake for a head.
    () => {
        const c = "#efe6cf",
            d = "#b9a67c";
        const head = new Block(0.55)
            .glue(ball(0, 1.18, -0.06, 0.82, 0.78, 0.8), c)
            .glue(ball(0, 0.78, 0.22, 0.56, 0.36, 0.46), c, 0.14)
            .glue(both(ball(0.5, 0.86, 0.42, 0.2, 0.13, 0.22)), c, 0.12)
            .glue(both(limb([0.1, 1.36, 0.7], [0.62, 1.34, 0.42], 0.09)), c, 0.12)
            .cut(both(ball(0.33, 1.12, 0.74, 0.29, 0.27, 0.32)), "#1b1512", 0.06)
            .cut(
                both(turn(ball(0.06, 0.86, 0.74, 0.055, 0.13, 0.2), [0.06, 0.86, 0.74], 0, 0, 0.35)),
                "#1b1512",
                0.03
            )
            .cut(both(ball(0.72, 0.72, 0.5, 0.2, 0.16, 0.3)), d, 0.12);
        mouthCut(head, 0.52, 0.6, 0.12);
        // cracks
        head.paint(limb([-0.3, 1.86, 0.3], [-0.12, 1.66, 0.55], 0.018), "#3a2c20", 0.02)
            .paint(limb([-0.12, 1.66, 0.55], [-0.24, 1.5, 0.66], 0.016), "#3a2c20", 0.02)
            .paint(limb([-0.12, 1.66, 0.55], [0.02, 1.56, 0.66], 0.014), "#3a2c20", 0.02);
        const jaw = new Block(0.55)
            .glue(ball(0, 0.24, 0.3, 0.5, 0.22, 0.46), c)
            .glue(box(0, 0.16, 0.56, 0.3, 0.14, 0.18, 0.1), c, 0.12);
        jawBase(jaw);
        const row = (n: number, h: number): [number, number][] =>
            Array.from({ length: n }, (_, i) => [
                ((i - (n - 1) / 2) / n) * 0.82,
                h + (i % 3 === 1 ? 0.03 : 0)
            ]);
        return {
            skin: c,
            fur: ["#17151a", "#3a3540"],
            hands: c,
            nails: "#6b5a3a",
            head,
            jaw,
            eye: { x: 0.33, y: 1.12, z: 0.62, r: 0.205, iris: "#8f1f1a", p: 0.26, white: "#fff7e0" },
            brow: null,
            browAt: [0.33, 1.4, 0.76],
            lid: "#cdbb90",
            life: i => {
                const h = [0.5, 0.62, 0.55, 0.66, 0.52, 0.58][i]!;
                return [
                    new Block(0.35)
                        .glue(limb([0, -0.05, 0], [0, h - 0.1, 0], 0.115), "#d3221c", 0.03)
                        .glue(ball(0.08, h * 0.55, 0.06, 0.05, 0.16, 0.05), "#d3221c", 0.05)
                        .glue(ball(-0.07, h * 0.3, 0.08, 0.05, 0.14, 0.05), "#d3221c", 0.05)
                        .glue(ball(0, 0.0, 0, 0.2, 0.07, 0.2), "#b51a16", 0.06)
                        .carve({ cell: 0.05, chisel: 0, wood: 0 }),
                    sweep(
                        [
                            [0, h, 0],
                            [0, h + 0.06, 0],
                            [0.01, h + 0.1, 0]
                        ],
                        () => 0.018,
                        () => "#1b1512",
                        { steps: 3, sides: 5, wood: 0 }
                    ),
                    sweep(
                        [
                            [0, h + 0.04, 0],
                            [0.01, h + 0.2, 0],
                            [0.03, h + 0.4, 0]
                        ],
                        k =>
                            0.105 *
                                Math.sin(Math.PI * Math.min(1, 0.18 + k * 0.82)) ** 0.8 *
                                (1 - k * 0.5) +
                            0.004,
                        k => (k < 0.45 ? "#ffd873" : "#ff9a2a"),
                        { steps: 10, sides: 8, wood: -1.6 }
                    )
                ];
            },
            crown: i => {
                const a = arc(i, 0.92, 0.72, 0.76, 1.16, -0.05);
                a[4]! *= 0.45;
                return a;
            },
            stub: "#b51a16",
            teeth: row(7, 0.15),
            lower: row(6, 0.12),
            tooth: "#f4ecd0"
        };
    },
    // 7 The six-pointer. A gentle soul who should not be here.
    q => {
        const c = "#9a5a2a",
            d = "#5d3216",
            l = "#e8cfa0";
        const head = new Block(0.6)
            .glue(ball(0, 1.14, -0.05, 0.72, 0.74, 0.7), c)
            .glue(limb([0, 1.0, 0.4], [0, 0.72, 1.02], 0.44, 0.31), c, 0.2)
            .glue(both(limb([0.12, 1.42, 0.52], [0.56, 1.4, 0.32], 0.12)), c, 0.12)
            .glue(ball(0, 0.86, 1.3, 0.22, 0.15, 0.13), "#1d1210", 0.05, 0.2)
            .cut(both(ball(0.1, 0.84, 1.42, 0.05, 0.05, 0.06)), "#000", 0.03)
            .cut(both(ball(0.42, 1.16, 0.56, 0.24, 0.24, 0.18)), d, 0.08);
        mouthCut(head, 0.52, 0.8, 0.3);
        head.paint(ball(0, 0.56, 0.95, 0.46, 0.17, 0.5), l, 0.1)
            .paint(ball(0, 1.62, 0.5, 0.14, 0.3, 0.3), d, 0.16)
            .paint(both(ball(0.42, 1.16, 0.6, 0.31, 0.3, 0.3)), l, 0.08);
        const jaw = new Block(0.6)
            .glue(ball(0, 0.3, 0.25, 0.48, 0.24, 0.44), c)
            .glue(limb([0, 0.3, 0.4], [0, 0.32, 0.98], 0.26, 0.2), l, 0.12);
        jawBase(jaw).glue(limb([0, 0.42, 0.4], [0, 0.42, 0.95], 0.12, 0.1), "#d9697a", 0.04, 0.3);
        const beam = [
            [0.26, 1.68, -0.1],
            [0.5, 2.05, -0.2],
            [0.98, 2.3, -0.16],
            [1.3, 2.62, -0.02]
        ];
        return {
            skin: c,
            fur: ["#6b3d1c", "#c99a62"],
            hands: d,
            nails: "#1d1210",
            head,
            jaw,
            eye: { x: 0.42, y: 1.16, z: 0.46, r: 0.245, iris: "#4a2710", p: 0.42 },
            brow: browBar(d, 0.22, 0.07, 0.04),
            browAt: [0.42, 1.5, 0.6],
            lid: "#7d4720",
            life: () => [
                sweep(
                    [
                        [0, -0.12, 0],
                        [0.02, 0.3, 0.05],
                        [-0.05, 0.72, 0.16]
                    ],
                    k => 0.12 * (1 - k * 0.8),
                    k => mixHex("#b98a55", "#fff3d6", smooth(k, 0.35, 0.75)),
                    { steps: 12, sides: 9, rough: 0.4 }
                )
            ],
            crown: i => {
                const s = i < 3 ? -1 : 1,
                    j = i < 3 ? i : 5 - i; // 0 = outer tip
                const P = [
                    [1.28, 2.6, -0.02, 0, -0.35, 1.05],
                    [0.88, 2.26, -0.16, 0, 0.12, 0.95],
                    [0.44, 1.96, -0.18, 0.35, 0.1, 0.8]
                ][j]!;
                return [P[0]! * s, P[1]!, P[2]!, P[3]!, P[4]! * s, P[5]!];
            },
            stub: "#fff3d6",
            ear: {
                at: [0.6, 1.42, -0.12],
                part: new Block(0.6)
                    .glue(limb([0, 0, 0], [0.62, 0.02, 0.06], 0.13, 0.05), c)
                    .glue(ball(0.32, 0.02, 0.02, 0.3, 0.17, 0.09), c, 0.08)
                    .cut(ball(0.36, 0.03, 0.14, 0.25, 0.11, 0.08), l, 0.05)
                    .carve({ cell: q })
            },
            teeth: [
                [-0.08, 0.13],
                [0.08, 0.14]
            ],
            toothZ: x => 1.12 - x * x,
            more(p, h) {
                for (const s of [-1, 1])
                    p.hang(
                        sweep(
                            beam.map(b => [b[0]! * s, b[1]!, b[2]!]),
                            k => 0.15 - k * 0.05,
                            k => mixHex("#8a5a30", "#b98a55", k),
                            { steps: 18, sides: 10 }
                        ),
                        h
                    );
            }
        };
    }
];

// ---------------------------------------------------------------- assembly

const NECK = 0.62;

export function percht(look: number, mat: MeshStandardMaterial) {
    const cell = 0.06,
        m = MASKS[look % 8]!(cell),
        p = new Puppet(),
        rnd = dice(look * 91 + 5);
    const chisel = m.chisel ?? 0.026;
    const body = p.bone(null, 0, 0, 0),
        head = p.bone(body, 0, NECK, 0),
        jaw = p.bone(head, 0, 0.5, 0.05);
    p.hang(
        m.head
            .glue(limb([0, 0.0, -0.12], [0, 0.6, -0.12], 0.4, 0.5), DARK, 0.03)
            .carve({ cell, chisel }),
        head
    );
    p.hang(place(m.jaw.carve({ cell, chisel }), 0, -0.5, -0.05), jaw);

    const f = face(p, head, m.eye, m.lid, m.brow, m.browAt);
    const tooth = (w: number, h: number, c: string) =>
        place(plain(new SphereGeometry(1, 9, 7), c, { rough: 0.3 }), 0, 0, 0, 0, 0, 0, [w, h, 0.07]);
    const tz = m.toothZ ?? ((x: number) => 0.92 - x * x * 0.9),
        ivory = m.tooth ?? "#f0dfae";
    for (const [x, h] of m.teeth ?? [])
        p.hang(
            place(
                tooth(0.085, h, ivory),
                x,
                0.5 - h * 0.35,
                tz(x) - 0.06,
                -0.1,
                0,
                (rnd() - 0.5) * 0.35
            ),
            head
        );
    for (const [x, h] of m.lower ?? [])
        p.hang(
            place(
                tooth(0.08, h, ivory),
                x,
                -0.08 + h * 0.4,
                tz(x) - 0.18,
                0.05,
                0,
                (rnd() - 0.5) * 0.4
            ),
            jaw
        );

    const cheeks: Bone[] = [];
    if (m.cheek)
        for (const s of [1, -1]) {
            const [x, y, z] = m.cheek.at,
                b = p.bone(head, x * s, y, z);
            p.hang(
                plain(new SphereGeometry(m.cheek.r, 14, 10), m.cheek.c, {
                    rough: 0.45,
                    wood: 1,
                    wear: 0.1
                }),
                b
            );
            cheeks.push(b);
        }
    const ears: Bone[] = [];
    if (m.ear)
        for (const s of [1, -1]) {
            const [x, y, z] = m.ear.at,
                b = p.bone(head, x * s, y, z);
            p.hang(s > 0 ? copy(m.ear.part) : place(copy(m.ear.part), 0, 0, 0, 0, 0, 0, [-1, 1, 1]), b);
            ears.push(b);
        }
    m.more?.(p, head, jaw);

    // The crown: six lives and the stubs they leave behind.
    const crown: Bone[] = [];
    for (let i = 0; i < 6; i++) {
        const [x, y, z, rx, rz, s] = m.crown(i) as [number, number, number, number, number, number];
        const b = p.bone(head, x, y, z);
        for (const q of m.life(i)) p.hang(place(q, 0, 0, 0, rx, 0, rz, s), b);
        crown.push(b);
        p.hang(
            place(
                plain(new SphereGeometry(0.1, 9, 5), m.stub, { rough: 0.95 }),
                x,
                y,
                z,
                0,
                0,
                rz,
                [1, 0.75, 1]
            ),
            head
        );
    }

    // Shaggy coat.
    const torso = new Block(0.95).glue(ball(0, -0.25, -0.12, 0.72, 0.95, 0.56), m.fur[0], 0.1).carve({
        cell: 0.12,
        chisel: 0,
        wood: 0
    });
    p.hang(torso, body);
    for (let row = 0; row < 4; row++) {
        const n = 15 - row,
            y = 0.62 - row * 0.3,
            R = [0.5, 0.68, 0.76, 0.78][row]!;
        for (let i = 0; i < n; i++) {
            const a = ((i + (row % 2) * 0.5) / n) * Math.PI * 2 + rnd() * 0.15;
            p.hang(
                place(
                    tuft(0.5 + rnd() * 0.2, 0.15, m.fur[0], rnd() < 0.55 ? m.fur[1] : m.fur[0], 0.16),
                    Math.sin(a) * R,
                    y + rnd() * 0.06,
                    Math.cos(a) * R * 0.76 - 0.12,
                    -0.25,
                    a,
                    0
                ),
                body
            );
        }
    }
    const L = hand(p, p.root, 1, m.hands, m.nails, cell),
        R = hand(p, p.root, -1, m.hands, m.nails, cell);

    // Sweat.
    const drops: Bone[] = [];
    for (let i = 0; i < 3; i++) {
        const b = p.bone(head);
        p.hang(
            sweep(
                [
                    [0, -0.07, 0],
                    [0, 0.03, 0],
                    [0, 0.17, 0]
                ],
                k => 0.085 * Math.sqrt(Math.max(0, 1 - k)) * Math.min(1, 0.45 + k * 3),
                () => "#bfe6f5",
                { steps: 8, sides: 8, wood: 0, rough: 0.05 }
            ),
            b
        );
        drops.push(b);
    }

    // Who was wearing it: a small bare person.
    const soul = p.bone(body, 0, 0.3, 0.02),
        sHead = p.bone(soul, 0, 0.62, 0);
    const bare = "#dcae74";
    p.hang(
        new Block(0.6)
            .glue(limb([0, -0.3, 0], [0, 0.35, 0], 0.32, 0.22), bare, 0.05)
            .paint(box(0, 0.12, 0, 1, 0.07, 1), m.skin, 0.02)
            .paint(box(0, -0.12, 0, 1, 0.07, 1), m.skin, 0.02)
            .carve({ cell: 0.07, chisel: 0.008 }),
        soul
    );
    p.hang(
        new Block(0.5)
            .glue(ball(0, 0.28, 0, 0.42, 0.42, 0.4), bare)
            .glue(ball(0, 0.24, 0.4, 0.07), "#d98a6a", 0.04)
            .paint(both(ball(0.25, 0.17, 0.34, 0.11, 0.08, 0.14)), "#e0745c", 0.1)
            .carve({ cell: 0.07, chisel: 0.008 }),
        sHead
    );
    for (let i = -1; i <= 1; i++)
        p.hang(
            place(
                sweep(
                    [
                        [0, 0, 0],
                        [i * 0.05, 0.13, 0],
                        [i * 0.16, 0.2, 0.05]
                    ],
                    k => 0.022 * (1 - k * 0.6),
                    () => "#4a2c16",
                    { steps: 5, sides: 5 }
                ),
                i * 0.05,
                0.68,
                0
            ),
            sHead
        );
    const sf = face(
        p,
        sHead,
        { x: 0.165, y: 0.34, z: 0.3, r: 0.155, iris: "#3a2412", p: 0.34, white: "#fffaf0" },
        bare,
        browBar("#4a2c16", 0.09, 0.03, 0.02),
        [0.16, 0.53, 0.4]
    );
    const sMouth = p.bone(sHead, 0, 0.09, 0.36);
    p.hang(
        place(
            plain(new SphereGeometry(1, 12, 8), "#4a120e", { rough: 0.9 }),
            0,
            0,
            0,
            0,
            0,
            0,
            [0.1, 0.07, 0.05]
        ),
        sMouth
    );

    const mesh: SkinnedMesh = p.build(mat);
    const homes = crown.map(b => b.position.clone());
    const earY = m.ear?.at[1] ?? 0;
    return {
        mesh,
        head,
        body,
        crown,
        soul,
        root: p.root,
        homes,
        /** 0 = masked, 1 = only the small one is left */ bare: 0,
        /** set by the death beat, in root space */ maskLoose: false,
        lives(n: number) {
            for (let i = 0; i < 6; i++) {
                const b = crown[i]!;
                if (b.parent !== head) head.add(b);
                b.position.copy(homes[i]!);
                b.rotation.set(0, 0, 0);
                b.scale.setScalar(i < n ? 1 : 0.0001);
            }
        },
        pose(a: Actor, now: number) {
            const v = a.v,
                sh = v[C.shake]! * 0.022,
                jx = Math.sin(now * 61 + look) * sh,
                jr = Math.sin(now * 53 + look * 2) * sh;
            const sq = 1 + v[C.squash]!,
                w = 1 / Math.sqrt(Math.max(0.4, sq));
            body.position.set(v[C.lean]! * 0.5 + jx, v[C.lift]!, v[C.bow]! * 0.45);
            body.rotation.set(v[C.bow]! * 0.7 - 0.05, v[C.twist]! * 0.75, -v[C.lean]! * 0.8, "YXZ");
            body.scale.set(w, sq * (1 - this.bare * 0.12), w);
            if (!this.maskLoose) {
                head.position.set(0, NECK, 0.02);
                head.scale.setScalar(1);
                head.rotation.set(
                    v[C.pitch]!,
                    v[C.yaw]! + v[C.twist]! * 0.25,
                    v[C.roll]! + jr * 1.6,
                    "YXZ"
                );
            }
            const alive = this.bare < 0.5;
            jaw.rotation.x = Math.max(-0.02, v[C.jaw]!) * 0.52 + (alive ? 0 : 0.3);
            jaw.position.y = 0.5 - Math.max(0, v[C.jaw]!) * 0.05;
            if (alive) poseFace(f, v, m.eye.r);
            else for (const g of f.glints) g.scale.setScalar(0.0001);
            // The mask is only wood once nobody is in it.
            const gone = alive ? 1 : 0.0001;
            for (let i = 0; i < 2; i++) {
                f.eyes[i]!.scale.setScalar(gone);
                f.upper[i]!.scale.setScalar(gone);
                f.lower[i]!.scale.setScalar(gone);
            }
            for (let i = 0; i < cheeks.length; i++) {
                const s = v[C.smile]!;
                cheeks[i]!.position.y = m.cheek!.at[1] + s * 0.09;
                cheeks[i]!.scale.setScalar(1 + s * 0.22);
            }
            for (let i = 0; i < ears.length; i++) {
                const s = i ? -1 : 1;
                ears[i]!.rotation.z =
                    s *
                    (-0.55 * a.fear * (alive ? 1 : 0) +
                        v[C.brow]! * 0.22 +
                        Math.sin(now * 2 + i) * 0.03 -
                        0.05);
                ears[i]!.rotation.y = s * (v[C.yaw]! * -0.1 + a.fear * 0.3);
                ears[i]!.position.y = earY;
            }
            for (let i = 0; i < 3; i++) {
                const k = (now * 0.55 + i * 0.37) % 1,
                    s = clamp(v[C.sweat]! * 1.4 - i * 0.2) * Math.sin(k * Math.PI) ** 0.5,
                    x = [0.62, -0.66, 0.2][i]!;
                const d = drops[i]!;
                d.position.set(
                    x * (1 + k * 0.12),
                    1.62 - k * 0.7,
                    0.48 + (i === 2 ? 0.26 : 0) + k * 0.1
                );
                d.scale.setScalar(Math.max(0.0001, alive ? s : 0));
            }
            // Flames, feathers and clover never stand quite still.
            for (let i = 0; i < 6; i++) {
                const b = crown[i]!;
                if (b.parent !== head) continue;
                b.rotation.z = Math.sin(now * 2.1 + i * 1.7) * 0.025 - v[C.roll]! * 0.12 + jr * 2;
                b.rotation.x = v[C.pitch]! * 0.1;
            }
            const s = this.bare;
            soul.scale.setScalar(Math.max(0.0001, s * 1.38));
            soul.position.y = lerp(-0.5, 0.56, s);
            sHead.rotation.set(v[C.pitch]!, v[C.yaw]! + v[C.twist]! * 0.25, v[C.roll]!, "YXZ");
            if (!alive) {
                poseFace(sf, v, 0.155);
                const o = clamp(v[C.jaw]!);
                sMouth.scale.set(lerp(0.9, 1, o) + Math.max(0, v[C.smile]!) * 0.5, 0.25 + o * 1.5, 1);
            }
            // Hands: over the eyes means over whichever eyes are in charge.
            const hs = lerp(1, 0.78, s);
            const hy = head.position.y + (alive ? 1.0 : 1.0),
                yaw = v[C.yaw]! + v[C.twist]!,
                cz = alive ? m.eye.z + 0.5 : 0.75,
                cy = v[C.lift]! + hy - 0.42 - v[C.pitch]! * 0.75;
            for (let i = 0; i < 2; i++) {
                const h = i ? R : L,
                    ex = (i ? -1 : 1) * (alive ? m.eye.x + 0.02 : 0.2);
                poseHand(
                    h,
                    v,
                    i ? C.handR : C.handL,
                    ex * Math.cos(yaw) + cz * Math.sin(yaw) + v[C.lean]! * 0.5,
                    cy,
                    cz * Math.cos(yaw) - ex * Math.sin(yaw) + v[C.bow]! * 0.9
                );
                h.wrist.position.x += jx;
                const tw =
                    smooth(Math.abs(v[C.twist]!), 0.45, 1.1) *
                    (v[C.twist]! + v[C.yaw]! * 0.8) *
                    (1 - v[(i ? C.handR : C.handL) + 8]!);
                if (tw) {
                    // Hands follow a body that has turned right round.
                    const x = h.wrist.position.x,
                        z = h.wrist.position.z,
                        co = Math.cos(tw),
                        si = Math.sin(tw);
                    h.wrist.position.x = x * co + z * si;
                    h.wrist.position.z = z * co - x * si;
                    h.wrist.rotation.y += tw;
                }
                h.wrist.scale.setScalar(hs);
            }
        }
    };
}
export type Percht = ReturnType<typeof percht>;
