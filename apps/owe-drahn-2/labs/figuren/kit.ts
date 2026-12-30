/**
 * The carving bench. Shapes are glued, cut and painted as distance fields, then meshed once at load,
 * so heads are really sculpted instead of being assembled from spheres and cones.
 * A whole character becomes one skinned mesh: one draw call, however many teeth it has.
 */
import {
    Bone,
    BufferAttribute,
    BufferGeometry,
    CatmullRomCurve3,
    Color,
    Matrix4,
    MeshStandardMaterial,
    Skeleton,
    SkinnedMesh,
    Vector3,
    Vector4
} from "three";

type RGB = [number, number, number];
const tmpC = new Color();
/** Hex to linear RGB. */
export const rgb = (hex: string): RGB => {
    tmpC.set(hex);
    return [tmpC.r, tmpC.g, tmpC.b];
};
export const mixHex = (a: string, b: string, k: number) =>
    "#" + new Color(a).lerp(new Color(b), k).getHexString();

/** Small repeatable random numbers. */
export const dice = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};

// ---------------------------------------------------------------- shapes

type Dist = (x: number, y: number, z: number) => number;
export interface Shape {
    f: Dist;
    /** minX minY minZ maxX maxY maxZ */ b: number[];
}
export const ball = (x: number, y: number, z: number, rx: number, ry = rx, rz = rx): Shape => ({
    f: (a, b, c) => {
        const p = (a - x) / rx,
            q = (b - y) / ry,
            r = (c - z) / rz;
        const k0 = Math.sqrt(p * p + q * q + r * r);
        if (k0 < 1e-4) return -Math.min(rx, ry, rz);
        const u = p / rx,
            v = q / ry,
            w = r / rz;
        return (k0 * (k0 - 1)) / Math.sqrt(u * u + v * v + w * w);
    },
    b: [x - rx, y - ry, z - rz, x + rx, y + ry, z + rz]
});
/** A round stick from a to b that may taper. */
export const limb = (a: number[], b: number[], ra: number, rb = ra): Shape => {
    const [ax, ay, az] = a as [number, number, number],
        dx = b[0]! - ax,
        dy = b[1]! - ay,
        dz = b[2]! - az,
        l2 = dx * dx + dy * dy + dz * dz;
    const m = Math.max(ra, rb);
    return {
        f: (x, y, z) => {
            const px = x - ax,
                py = y - ay,
                pz = z - az;
            const h = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / l2));
            const qx = px - dx * h,
                qy = py - dy * h,
                qz = pz - dz * h;
            return Math.sqrt(qx * qx + qy * qy + qz * qz) - (ra + (rb - ra) * h);
        },
        b: [0, 1, 2]
            .map(i => Math.min(a[i]!, b[i]!) - m)
            .concat([0, 1, 2].map(i => Math.max(a[i]!, b[i]!) + m))
    };
};
export const box = (
    x: number,
    y: number,
    z: number,
    hx: number,
    hy: number,
    hz: number,
    r = 0.05
): Shape => ({
    f: (a, b, c) => {
        const p = Math.abs(a - x) - hx + r,
            q = Math.abs(b - y) - hy + r,
            s = Math.abs(c - z) - hz + r;
        const u = Math.max(p, 0),
            v = Math.max(q, 0),
            w = Math.max(s, 0);
        return Math.sqrt(u * u + v * v + w * w) + Math.min(Math.max(p, q, s), 0) - r;
    },
    b: [x - hx, y - hy, z - hz, x + hx, y + hy, z + hz]
});
/** Left and right at once. */
export const both = (s: Shape): Shape => {
    const m = Math.max(Math.abs(s.b[0]!), Math.abs(s.b[3]!));
    return {
        f: (x, y, z) => s.f(Math.abs(x), y, z),
        b: [-m, s.b[1]!, s.b[2]!, m, s.b[4]!, s.b[5]!]
    };
};
const M = new Matrix4();
/** Turn a shape about a point. */
export const turn = (s: Shape, at: number[], rx: number, ry: number, rz: number): Shape => {
    const e = M.makeRotationX(rx)
        .multiply(new Matrix4().makeRotationY(ry))
        .multiply(new Matrix4().makeRotationZ(rz))
        .elements.slice();
    const [cx, cy, cz] = at as [number, number, number];
    let R = 0;
    for (const i of [0, 3])
        for (const j of [1, 4])
            for (const k of [2, 5])
                R = Math.max(R, Math.hypot(s.b[i]! - cx, s.b[j]! - cy, s.b[k]! - cz));
    return {
        f: (x, y, z) => {
            x -= cx;
            y -= cy;
            z -= cz;
            return s.f(
                e[0]! * x + e[1]! * y + e[2]! * z + cx,
                e[4]! * x + e[5]! * y + e[6]! * z + cy,
                e[8]! * x + e[9]! * y + e[10]! * z + cz
            );
        },
        b: [cx - R, cy - R, cz - R, cx + R, cy + R, cz + R]
    };
};
/** Body of revolution round the y axis from [radius, height] points, bottom to top. */
export const lathe = (pts: number[][]): Shape => {
    let R = 0;
    for (const p of pts) R = Math.max(R, p[0]!);
    return {
        f: (x, y, z) => {
            const r = Math.sqrt(x * x + z * z);
            let d = Infinity,
                inside = false;
            for (let i = 0; i < pts.length; i++) {
                const a = pts[i]!,
                    b = pts[(i + 1) % pts.length]!;
                const ex = b[0]! - a[0]!,
                    ey = b[1]! - a[1]!,
                    wx = r - a[0]!,
                    wy = y - a[1]!;
                const h = Math.min(1, Math.max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1)));
                d = Math.min(d, (wx - ex * h) ** 2 + (wy - ey * h) ** 2);
                if (a[1]! > y !== b[1]! > y && r < (ex * wy) / ey + a[0]!) inside = !inside;
            }
            return inside ? -Math.sqrt(d) : Math.sqrt(d);
        },
        b: [-R, pts[0]![1]!, -R, R, pts[pts.length - 1]![1]!, R]
    };
};

// ---------------------------------------------------------------- a block of wood

interface Cut {
    s: Shape;
    c: RGB;
    k: number;
    op: "glue" | "cut" | "paint";
    rough: number;
}
export interface Part {
    pos: Float32Array;
    nor: Float32Array;
    col: Float32Array;
    /** roughness, occlusion, wear, wood (0 = glass or cloth, 1 = wood, -1 = glows) */
    surf: Float32Array;
    idx: Uint32Array;
}

const hash = (x: number, y: number, z: number) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
};
/** 0 in the middle of a gouge mark, about 1 on the ridges between marks. */
function gouge(x: number, y: number, z: number) {
    const X = Math.floor(x - 0.5),
        Y = Math.floor(y - 0.5),
        Z = Math.floor(z - 0.5);
    let best = 9;
    for (let i = 0; i < 2; i++)
        for (let j = 0; j < 2; j++)
            for (let k = 0; k < 2; k++) {
                const a = X + i,
                    b = Y + j,
                    c = Z + k;
                const dx = a + 0.25 + 0.5 * hash(a, b, c) - x,
                    dy = b + 0.25 + 0.5 * hash(b, c, a) - y,
                    dz = c + 0.25 + 0.5 * hash(c, a, b) - z;
                best = Math.min(best, dx * dx + dy * dy + dz * dz);
            }
    return Math.min(1, best * 1.6);
}

/** Phones get a coarser chisel: 1 = full detail. Set before anything is carved. */
export const coarse = { k: 1 };

export class Block {
    private cuts: Cut[] = [];
    constructor(private rough = 0.62) {}
    glue(s: Shape, c: string, k = 0.12, rough = this.rough) {
        this.cuts.push({ s, c: rgb(c), k, op: "glue", rough });
        return this;
    }
    cut(s: Shape, c: string, k = 0.05, rough = 0.9) {
        this.cuts.push({ s, c: rgb(c), k, op: "cut", rough });
        return this;
    }
    /** Colour only. k is how soft the brush edge is. */
    paint(s: Shape, c: string, k = 0.03, rough = this.rough) {
        this.cuts.push({ s, c: rgb(c), k, op: "paint", rough });
        return this;
    }
    private dist: Dist = (x, y, z) => {
        let d = 1e3;
        for (const c of this.cuts) {
            if (c.op === "paint") continue;
            const e = c.s.f(x, y, z);
            if (c.op === "glue") {
                const h = Math.max(c.k - Math.abs(d - e), 0) / c.k;
                d = Math.min(d, e) - h * h * c.k * 0.25;
            } else {
                const h = Math.max(c.k - Math.abs(d + e), 0) / c.k;
                d = Math.max(d, -e) + h * h * c.k * 0.25;
            }
        }
        return d;
    };
    /**
     * cell: mesh size. chisel: depth of the gouge marks, 0 for smooth. wood: 1 shows grain and worn paint.
     */
    carve({ cell = 0.06, chisel = 0.02, mark = 0.24, wood = 1 } = {}): Part {
        cell *= coarse.k;
        const base = this.dist,
            b = [9, 9, 9, -9, -9, -9];
        for (const c of this.cuts)
            if (c.op === "glue")
                for (let i = 0; i < 3; i++) {
                    b[i] = Math.min(b[i]!, c.s.b[i]!);
                    b[i + 3] = Math.max(b[i + 3]!, c.s.b[i + 3]!);
                }
        const pad = cell * 2.2,
            ox = b[0]! - pad,
            oy = b[1]! - pad,
            oz = b[2]! - pad;
        const B = 4,
            up = (v: number) => Math.ceil(v / cell / B) * B + 1;
        const nx = up(b[3]! - ox + pad),
            ny = up(b[4]! - oy + pad),
            nz = up(b[5]! - oz + pad);
        const g = new Float32Array(nx * ny * nz),
            at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
        // Skip whole blocks that are far from the surface.
        const half = (B * cell) / 2,
            far = half * 1.733 * 1.7;
        for (let k = 0; k < nz; k += B)
            for (let j = 0; j < ny; j += B)
                for (let i = 0; i < nx; i += B) {
                    const m = base(ox + i * cell + half, oy + j * cell + half, oz + k * cell + half),
                        skip = Math.abs(m) > far;
                    for (let c = k; c < Math.min(nz, k + B); c++)
                        for (let e = j; e < Math.min(ny, j + B); e++)
                            for (let a = i; a < Math.min(nx, i + B); a++)
                                g[at(a, e, c)] = skip
                                    ? m
                                    : base(ox + a * cell, oy + e * cell, oz + c * cell);
                }
        const vid = new Int32Array(g.length).fill(-1),
            P: number[] = [],
            I: number[] = [];
        for (let k = 0; k < nz - 1; k++)
            for (let j = 0; j < ny - 1; j++)
                for (let i = 0; i < nx - 1; i++) {
                    let sx = 0,
                        sy = 0,
                        sz = 0,
                        n = 0;
                    const o = at(i, j, k);
                    const s0 = g[o]! < 0;
                    if (
                        g[o + 1]! < 0 === s0 &&
                        g[o + nx]! < 0 === s0 &&
                        g[o + nx + 1]! < 0 === s0 &&
                        g[o + nx * ny]! < 0 === s0 &&
                        g[o + nx * ny + 1]! < 0 === s0 &&
                        g[o + nx * ny + nx]! < 0 === s0 &&
                        g[o + nx * ny + nx + 1]! < 0 === s0
                    )
                        continue;
                    for (let ax = 0; ax < 3; ax++)
                        for (let u = 0; u < 2; u++)
                            for (let v = 0; v < 2; v++) {
                                const a = [0, 0, 0];
                                a[(ax + 1) % 3] = u;
                                a[(ax + 2) % 3] = v;
                                const p = g[at(i + a[0]!, j + a[1]!, k + a[2]!)]!;
                                a[ax] = 1;
                                const q = g[at(i + a[0]!, j + a[1]!, k + a[2]!)]!;
                                if (p < 0 === q < 0) continue;
                                a[ax] = p / (p - q);
                                sx += a[0]!;
                                sy += a[1]!;
                                sz += a[2]!;
                                n++;
                            }
                    vid[o] = P.length / 3;
                    P.push(
                        ox + (i + sx / n) * cell,
                        oy + (j + sy / n) * cell,
                        oz + (k + sz / n) * cell
                    );
                }
        const step = [1, nx, nx * ny];
        for (let k = 1; k < nz - 1; k++)
            for (let j = 1; j < ny - 1; j++)
                for (let i = 1; i < nx - 1; i++) {
                    const o = at(i, j, k);
                    for (let ax = 0; ax < 3; ax++) {
                        const s = g[o]! < 0;
                        if (s === g[o + step[ax]!]! < 0) continue;
                        const u = step[(ax + 1) % 3]!,
                            v = step[(ax + 2) % 3]!;
                        const a = vid[o - u - v]!,
                            c = vid[o - v]!,
                            d = vid[o]!,
                            e = vid[o - u]!;
                        if (s) I.push(a, c, d, a, d, e);
                        else I.push(a, d, c, a, e, d);
                    }
                }
        // Pull the points onto the real, chiselled surface and read normals, dirt and wear from it.
        const f: Dist = chisel
            ? (x, y, z) => base(x, y, z) + chisel * (1 - gouge(x / mark, y / mark / 1.7, z / mark))
            : base;
        const n = P.length / 3,
            out: Part = {
                pos: new Float32Array(P),
                nor: new Float32Array(n * 3),
                col: new Float32Array(n * 3),
                surf: new Float32Array(n * 4),
                idx: new Uint32Array(I)
            };
        const h = cell * 0.5;
        for (let v = 0; v < n; v++) {
            let x = P[v * 3]!,
                y = P[v * 3 + 1]!,
                z = P[v * 3 + 2]!,
                gx = 0,
                gy = 1,
                gz = 0;
            for (let it = 0; it < 2; it++) {
                const a = f(x + h, y - h, z - h),
                    c = f(x - h, y - h, z + h),
                    d = f(x - h, y + h, z - h),
                    e = f(x + h, y + h, z + h);
                gx = a - c - d + e;
                gy = -a - c + d + e;
                gz = -a + c - d + e;
                const l = Math.hypot(gx, gy, gz) || 1;
                gx /= l;
                gy /= l;
                gz /= l;
                if (it === 0) {
                    const q = Math.max(-cell, Math.min(cell, f(x, y, z)));
                    x -= gx * q;
                    y -= gy * q;
                    z -= gz * q;
                }
            }
            out.pos.set([x, y, z], v * 3);
            out.nor.set([gx, gy, gz], v * 3);
            const near = base(x + gx * 0.09, y + gy * 0.09, z + gz * 0.09) / 0.09,
                wide = base(x + gx * 0.28, y + gy * 0.28, z + gz * 0.28) / 0.28,
                in_ = base(x - gx * 0.07, y - gy * 0.07, z - gz * 0.07) / 0.07;
            const ao = Math.max(0, Math.min(1, near * 0.45 + wide * 0.6)),
                wear = Math.max(0, Math.min(1, (1 + in_) * 1.5));
            let r = 0.5,
                q = 0.5,
                w = 0.5,
                ro = this.rough,
                d = 1e3;
            for (const c of this.cuts) {
                const e = c.s.f(x, y, z);
                let m = 0;
                if (c.op === "glue") {
                    m = Math.max(0, Math.min(1, 0.5 + (0.5 * (d - e)) / Math.min(c.k, 0.05)));
                    d = Math.min(d, e);
                } else if (c.op === "cut") m = Math.max(0, Math.min(1, 0.5 + (0.02 - e) / 0.04));
                else m = Math.max(0, Math.min(1, 0.5 - e / Math.max(c.k, cell * 0.8)));
                r += (c.c[0] - r) * m;
                q += (c.c[1] - q) * m;
                w += (c.c[2] - w) * m;
                ro += (c.rough - ro) * m;
            }
            out.col.set([r, q, w], v * 3);
            out.surf.set([ro, ao, wear, wood], v * 4);
        }
        return out;
    }
}

/** Use an ordinary three.js geometry as a part. */
export function plain(
    g: BufferGeometry,
    c: string,
    { rough = 0.6, wood = 0, ao = 1, wear = 0 } = {}
): Part {
    const n = g.attributes.position!.count,
        [r, q, b] = rgb(c),
        out: Part = {
            pos: new Float32Array(g.attributes.position!.array),
            nor: new Float32Array(g.attributes.normal!.array),
            col: new Float32Array(n * 3),
            surf: new Float32Array(n * 4),
            idx: g.index ? new Uint32Array(g.index.array) : Uint32Array.from({ length: n }, (_, i) => i)
        };
    for (let i = 0; i < n; i++) {
        out.col.set([r, q, b], i * 3);
        out.surf.set([rough, ao, wear, wood], i * 4);
    }
    return out;
}

/** Sweep a round section along points: horns, tentacles, curls, stalks. k runs 0..1 along the length. */
export function sweep(
    pts: number[][],
    radius: (k: number) => number,
    color: (k: number) => string,
    { steps = 14, sides = 10, rough = 0.5, wood = 1, flat = 1 } = {}
): Part {
    steps = Math.max(3, Math.round(steps / coarse.k ** 1.5));
    sides = Math.max(5, Math.round(sides / coarse.k));
    const curve = new CatmullRomCurve3(pts.map(p => new Vector3(p[0], p[1], p[2])));
    const fr = curve.computeFrenetFrames(steps, false),
        N = (steps + 1) * (sides + 1) + 1;
    const out: Part = {
            pos: new Float32Array(N * 3),
            nor: new Float32Array(N * 3),
            col: new Float32Array(N * 3),
            surf: new Float32Array(N * 4),
            idx: new Uint32Array(0)
        },
        I: number[] = [],
        p = new Vector3();
    let v = 0;
    for (let i = 0; i <= steps; i++) {
        const k = i / steps,
            r = radius(k),
            dr =
                (radius(Math.min(1, k + 0.02)) - radius(Math.max(0, k - 0.02))) /
                0.04 /
                curve.getLength(),
            c = rgb(color(k)),
            T = fr.tangents[i]!,
            A = fr.normals[i]!,
            Bn = fr.binormals[i]!;
        curve.getPointAt(k, p);
        for (let j = 0; j <= sides; j++) {
            const a = (j / sides) * Math.PI * 2,
                s = Math.sin(a) * flat,
                q = Math.cos(a);
            const x = A.x * q + Bn.x * s,
                y = A.y * q + Bn.y * s,
                z = A.z * q + Bn.z * s;
            out.pos.set([p.x + x * r, p.y + y * r, p.z + z * r], v * 3);
            const nx = x - T.x * dr,
                ny = y - T.y * dr,
                nz = z - T.z * dr,
                l = Math.hypot(nx, ny, nz) || 1;
            out.nor.set([nx / l, ny / l, nz / l], v * 3);
            out.col.set(c, v * 3);
            out.surf.set([rough, 0.55 + 0.45 * Math.min(1, k * 5), 0.15, wood], v * 4);
            if (i < steps && j < sides) {
                const w = sides + 1;
                I.push(v, v + 1, v + w, v + 1, v + w + 1, v + w);
            }
            v++;
        }
    }
    const e = fr.tangents[steps]!;
    out.pos.set(
        [p.x + e.x * radius(1) * 0.6, p.y + e.y * radius(1) * 0.6, p.z + e.z * radius(1) * 0.6],
        v * 3
    );
    out.nor.set([e.x, e.y, e.z], v * 3);
    out.col.set(rgb(color(1)), v * 3);
    out.surf.set([rough, 1, 0.15, wood], v * 4);
    for (let j = 0; j < sides; j++) I.push(v - sides - 1 + j, v - sides + j, v);
    out.idx = new Uint32Array(I);
    return out;
}

/** Move, turn and scale a finished part. Returns the same part. */
export function place(
    p: Part,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
    s: number | [number, number, number] = 1
): Part {
    const [sx, sy, sz] = typeof s === "number" ? [s, s, s] : s;
    const m = new Matrix4()
        .makeRotationZ(rz)
        .multiply(new Matrix4().makeRotationY(ry))
        .multiply(new Matrix4().makeRotationX(rx));
    const v = new Vector3();
    for (let i = 0; i < p.pos.length; i += 3) {
        v.set(p.pos[i]! * sx, p.pos[i + 1]! * sy, p.pos[i + 2]! * sz)
            .applyMatrix4(m)
            .toArray(p.pos, i);
        p.pos[i]! += x;
        p.pos[i + 1]! += y;
        p.pos[i + 2]! += z;
        v.set(p.nor[i]! / sx, p.nor[i + 1]! / sy, p.nor[i + 2]! / sz)
            .applyMatrix4(m)
            .normalize()
            .toArray(p.nor, i);
    }
    if (sx * sy * sz < 0)
        for (let i = 0; i < p.idx.length; i += 3) {
            const a = p.idx[i]!;
            p.idx[i] = p.idx[i + 1]!;
            p.idx[i + 1] = a;
        }
    return p;
}
export const copy = (p: Part): Part => ({
    pos: p.pos.slice(),
    nor: p.nor.slice(),
    col: p.col.slice(),
    surf: p.surf.slice(),
    idx: p.idx.slice()
});

// ---------------------------------------------------------------- puppet

/** Bones with parts hung on them. Parts are modelled in the space of their bone. */
export class Puppet {
    readonly root = new Bone();
    readonly bones: Bone[] = [this.root];
    private at: number[][] = [[0, 0, 0]];
    private parts: {
        p: Part;
        bone: number;
        to?: number;
        w?: (x: number, y: number, z: number) => number;
    }[] = [];
    bone(parent: Bone | null, x = 0, y = 0, z = 0) {
        const b = new Bone(),
            up = parent ?? this.root,
            o = this.at[this.bones.indexOf(up)]!;
        b.position.set(x, y, z);
        up.add(b);
        this.bones.push(b);
        this.at.push([o[0]! + x, o[1]! + y, o[2]! + z]);
        return b;
    }
    /** With `to` and `w`, points are shared between two bones, so cloth can bend. w = share of `to`. */
    hang(p: Part, bone: Bone, to?: Bone, w?: (x: number, y: number, z: number) => number) {
        this.parts.push({
            p,
            bone: this.bones.indexOf(bone),
            to: to && this.bones.indexOf(to),
            w
        });
        return this;
    }
    build(mat: MeshStandardMaterial) {
        let n = 0,
            m = 0;
        for (const { p } of this.parts) {
            n += p.pos.length / 3;
            m += p.idx.length;
        }
        const pos = new Float32Array(n * 3),
            nor = new Float32Array(n * 3),
            col = new Float32Array(n * 3),
            surf = new Float32Array(n * 4),
            si = new Uint16Array(n * 4),
            sw = new Float32Array(n * 4),
            idx = new Uint32Array(m);
        let v = 0,
            q = 0;
        for (const { p, bone, to, w } of this.parts) {
            const o = this.at[bone]!,
                c = p.pos.length / 3;
            for (let i = 0; i < c; i++) {
                const x = p.pos[i * 3]!,
                    y = p.pos[i * 3 + 1]!,
                    z = p.pos[i * 3 + 2]!;
                pos.set([x + o[0]!, y + o[1]!, z + o[2]!], (v + i) * 3);
                const k = w ? w(x, y, z) : 0;
                si.set([bone, to ?? 0, 0, 0], (v + i) * 4);
                sw.set([1 - k, k, 0, 0], (v + i) * 4);
            }
            nor.set(p.nor, v * 3);
            col.set(p.col, v * 3);
            surf.set(p.surf, v * 4);
            for (let i = 0; i < p.idx.length; i++) idx[q + i] = p.idx[i]! + v;
            v += c;
            q += p.idx.length;
        }
        const g = new BufferGeometry();
        g.setAttribute("position", new BufferAttribute(pos, 3));
        g.setAttribute("normal", new BufferAttribute(nor, 3));
        g.setAttribute("color", new BufferAttribute(col, 3));
        g.setAttribute("surf", new BufferAttribute(surf, 4));
        g.setAttribute("skinIndex", new BufferAttribute(si, 4));
        g.setAttribute("skinWeight", new BufferAttribute(sw, 4));
        g.setIndex(new BufferAttribute(idx, 1));
        const mesh = new SkinnedMesh(g, mat);
        mesh.add(this.root);
        mesh.bind(
            new Skeleton(
                this.bones,
                this.at.map(a => new Matrix4().makeTranslation(-a[0]!, -a[1]!, -a[2]!))
            ),
            new Matrix4()
        );
        mesh.frustumCulled = false;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.parts = [];
        return mesh;
    }
}

/** What a painted face needs to know. Drawn in the shader, so it can bend and blink without any geometry. */
export interface Ink {
    [k: string]: { value: any };
}
export const ink = (
    head: number[],
    lid: string,
    eye: number[],
    mouth: number[],
    round: number
): Ink => ({
    uAt: { value: new Vector3(head[0], head[1], head[2]) },
    uLidC: { value: new Color(lid) },
    /** x y width height of an eye */ uEye: {
        value: new Vector4(...(eye as [number, number, number, number]))
    },
    /** y, width, round = how far the face bends round the head */ uMo: {
        value: new Vector3(mouth[0], mouth[1], round)
    },
    /** gaze x y, lid left, lid right */ uGaze: { value: new Vector4(0, 0, 1, 1) },
    /** frown, lower lid, jaw, smile */ uMood: { value: new Vector4() },
    /** sweat, tears, dizzy, time */ uWet: { value: new Vector4() }
});
const FACE = `
if(vSurf.w>1.5){
    vec3 q=vWood-uAt;
    if(q.z>0.){
    vec2 f=vec2(atan(q.x,q.z)*uMo.z,q.y);
    float aa=max(fwidth(f.x),fwidth(f.y))*.9+.002;
    vec3 inkC=vec3(.018,.01,.008);
    float side=f.x<0.?-1.:1.;
    // blush
    float bl=1.-smoothstep(.02,.15,length((f-vec2(side*(uEye.x+.17),uEye.y-uEye.w-.06))*vec2(1.,1.4)));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,.12,.09),bl*(.42+.35*clamp(uMood.w,0.,1.)));
    // eyes
    vec2 e=vec2(f.x-side*uEye.x,f.y-uEye.y);
    float lid=side>0.?uGaze.z:uGaze.w;
    float wide=1.+max(0.,lid-1.)*.35;
    vec2 er=uEye.zw*wide;
    float d=(length(e/er)-1.)*min(er.x,er.y);
    if(d<.03){
        vec3 c=vec3(.93,.9,.82);
        vec2 look=uGaze.xy*er*vec2(.52,.5);
        float pd=length((e-look)/vec2(1.,1.12));
        float pr=er.x*mix(.5,.36,clamp((lid-1.)*2.5,0.,1.));
        if(uWet.z>.01){
            float an=atan(e.y,e.x),rr=length(e/er);
            float sp=sin(rr*17.-an-uWet.w*9.*side);
            c=mix(c,inkC,smoothstep(-.25,.25,sp)*smoothstep(1.,.95,rr));
        }else{
            c=mix(c,inkC,1.-smoothstep(pr-aa,pr+aa,pd));
            c=mix(c,vec3(1.35),1.-smoothstep(pr*.3-aa,pr*.3+aa,length(e-look-vec2(-pr*.32,pr*.38))));
        }
        float slant=uMood.x*side*e.x*.75;
        float top=er.y*(clamp(lid,0.,1.12)*2.05-1.02)+slant*smoothstep(0.,.25,lid);
        float low=-er.y*(1.02-uMood.y*.75)-(e.x*e.x)*uMood.y*1.8;
        top=max(top,low);
        float cov=smoothstep(top-aa,top+aa,e.y);
        cov=max(cov,1.-smoothstep(low-aa,low+aa,e.y));
        c=mix(c,uLidC,cov);
        float ln=min(abs(e.y-top),abs(e.y-low)+step(uMood.y,.05)*9.);
        c=mix(c,inkC,1.-smoothstep(.016,.016+aa*1.6,ln));
        c=mix(c,inkC,smoothstep(-.022-aa,-.022,d));
        diffuseColor.rgb=mix(c,diffuseColor.rgb,smoothstep(0.,aa*1.4,d));
        roughnessFace=mix(.12,roughnessFace,smoothstep(0.,aa,d));
    }
    // mouth
    float w=uMo.y*(1.+.28*uMood.w-.32*max(0.,uMood.z-.6)*(1.-max(0.,uMood.w)));
    float mx=f.x/w;
    if(abs(mx)<1.25){
        float bend=uMood.w*.13*mx*mx-uMood.w*.045;
        float y=f.y-uMo.x-bend;
        float arch=sqrt(max(0.,1.-mx*mx));
        float open=max(0.,uMood.z)*.2*arch;
        float up=open*.35,dn=-open*1.1;
        float in_=min(up-y,y-dn);
        float edge=abs(mx)>1.?length(vec2((abs(mx)-1.)*w,y)):max(0.,-in_);
        float lineW=.02;
        vec3 c=vec3(.2,.012,.015);
        float tongue=length((vec2(f.x,y-dn-.01))/vec2(w*.55,.075*(.4+uMood.z)));
        c=mix(vec3(.78,.13,.14),c,smoothstep(.93,1.,tongue));
        float teeth=smoothstep(up-.055-aa,up-.055+aa,y)*step(.25,uMood.z)*step(abs(fract(f.x*7.+.5)-.5)*2.,.93);
        c=mix(c,vec3(.93,.88,.74),teeth);
        float ins=smoothstep(-aa,aa,in_)*step(abs(mx),1.);
        c=mix(inkC,c,ins*smoothstep(lineW*.4,lineW*.4+aa,in_));
        diffuseColor.rgb=mix(c,diffuseColor.rgb,smoothstep(lineW-aa,lineW+aa,edge));
    }
    // sweat and tears
    if(uWet.x+uWet.y>.02){
        for(int i=0;i<4;i++){
            float fi=float(i),tear=step(1.5,fi),amt=mix(uWet.x,uWet.y,tear);
            float k=fract(uWet.w*(.45+.13*fi)+fi*.37);
            vec2 at=tear>.5?vec2((fi>2.5?1.:-1.)*uEye.x*1.15,uEye.y-uEye.w-k*.42):vec2((fi>.5?1.:-1.)*(uEye.x+.27),uEye.y+.42-k*.75);
            vec2 g=f-at;g.x*=1.+max(0.,g.y)*9.;
            float r=.052*amt*sin(k*3.1416);
            float dd=length(g)-r;
            vec3 wc=mix(vec3(.25,.62,.8),vec3(1.2),1.-smoothstep(.0,.014,length(g+vec2(.012,-.012))-r*.25));
            diffuseColor.rgb=mix(wc,diffuseColor.rgb,clamp(smoothstep(-aa,aa,dd)+step(r,.004),0.,1.));
        }
    }
    }
}`;

/** Painted wood: grain, paint rubbed off the edges, dirt in the grooves. Glass and cloth pass through. */
export function woodMaterial({
    bare = "#b98449",
    dirt = "#2a1408",
    worn = 1,
    face = null as Ink | null
} = {}) {
    const m = new MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    m.onBeforeCompile = s => {
        s.uniforms.uBare = { value: new Color(bare) };
        s.uniforms.uDirt = { value: new Color(dirt) };
        s.uniforms.uWorn = { value: worn };
        if (face) Object.assign(s.uniforms, face);
        s.vertexShader = s.vertexShader
            .replace(
                "#include <common>",
                "#include <common>\nattribute vec4 surf;varying vec4 vSurf;varying vec3 vWood;"
            )
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSurf=surf;vWood=position;");
        s.fragmentShader = s.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>
                varying vec4 vSurf;varying vec3 vWood;uniform vec3 uBare,uDirt;uniform float uWorn;
                ${face ? "uniform vec3 uAt,uLidC,uMo;uniform vec4 uEye,uGaze,uMood,uWet;" : ""}
                float roughnessFace;
                float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
                float n31(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
                    return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
                    mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}`
            )
            .replace(
                "#include <color_fragment>",
                `#include <color_fragment>
                roughnessFace=vSurf.x;
                if(vSurf.w>.5){
                    vec3 p=vWood;
                    float warp=n31(p*vec3(2.,.7,2.))*1.6;
                    float ring=fract(length(p.xz+vec2(.35,.2))*7.+warp+p.y*.25);
                    float fine=n31(p*vec3(42.,3.2,42.));
                    float grain=smoothstep(.0,.75,ring)*smoothstep(1.,.8,ring)*.55+fine*.45;
                    vec3 bare=uBare*mix(.62,1.18,grain);
                    float patchy=n31(p*vec3(7.,3.,7.))*.6+n31(p*19.)*.4;
                    float rub=smoothstep(.62,.8,vSurf.z*.95+patchy*.46-.03);
                    diffuseColor.rgb=mix(diffuseColor.rgb*mix(1.-.34*uWorn,1.+.1*uWorn,grain),bare,rub*.82*uWorn);
                }
                diffuseColor.rgb=mix(mix(uDirt,diffuseColor.rgb,.25),diffuseColor.rgb,smoothstep(.0,.8,vSurf.y));
                ${face ? FACE : ""}`
            )
            .replace("#include <roughnessmap_fragment>", "float roughnessFactor=roughnessFace;")
            .replace(
                "#include <emissivemap_fragment>",
                "if(vSurf.w<-.5)totalEmissiveRadiance+=vColor.rgb*-vSurf.w;"
            );
    };
    m.customProgramCacheKey = () => (face ? "wood-face" : "wood");
    return m;
}
