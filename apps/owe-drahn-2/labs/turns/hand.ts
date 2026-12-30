import {
    Bone,
    BufferGeometry,
    CapsuleGeometry,
    CylinderGeometry,
    Float32BufferAttribute,
    Group,
    LatheGeometry,
    Mesh,
    MeshStandardMaterial,
    Skeleton,
    SkinnedMesh,
    Uint16BufferAttribute,
    Vector2,
    Vector3
} from "three";

type P = [number, number, number];
const smin = (a: number, b: number, k: number) => {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
};
/** Distance to a stick that may taper. */
const stick = (x: number, y: number, z: number, a: P, b: P, ra: number, rb: number) => {
    const bx = b[0] - a[0],
        by = b[1] - a[1],
        bz = b[2] - a[2],
        px = x - a[0],
        py = y - a[1],
        pz = z - a[2],
        t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
    return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
};
const chain = (x: number, y: number, z: number, pts: P[], r: number[]) => {
    let d = 9;
    for (let i = 0; i + 1 < pts.length; i++)
        d = Math.min(d, stick(x, y, z, pts[i]!, pts[i + 1]!, r[i]!, r[i + 1]!));
    return d;
};
// A right hand in a glove, pointing along +X, back of the hand up, thumb on -Z.
const curled = (z: number, k: number): P[] => [
    [0.02, 0.07, z],
    [0.44 * k, -0.06, z],
    [0.3 * k, -0.42, z],
    [-0.08, -0.4, z]
];
const FINGERS: [P[], number][] = [
    [curled(-0.02, 1), 0.185],
    [curled(0.3, 0.94), 0.175],
    [curled(0.58, 0.8), 0.155]
];
const INDEX: P[] = [
    [0, 0.07, -0.34],
    [0.72, 0.1, -0.36],
    [1.24, 0.08, -0.36],
    [1.72, 0.03, -0.35]
];
const THUMB: P[] = [
    [-0.72, -0.08, -0.36],
    [-0.36, -0.13, -0.66],
    [0.2, -0.17, -0.63]
];
const dIndex = (x: number, y: number, z: number) => chain(x, y, z, INDEX, [0.2, 0.175, 0.165, 0.15]);
const dThumb = (x: number, y: number, z: number) => chain(x, y, z, THUMB, [0.24, 0.2, 0.17]);
const dRest = (x: number, y: number, z: number) => {
    const qx = Math.abs(x + 0.5) - 0.3,
        qy = Math.abs(y - 0.0) - 0.06,
        qz = Math.abs(z - 0.1) - 0.3;
    let d =
        Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) +
        Math.min(Math.max(qx, qy, qz), 0) -
        0.27;
    d = smin(d, stick(x, y, z, [-0.8, 0, 0.05], [-1.5, 0, 0.05], 0.34, 0.33), 0.3);
    for (const [pts, r] of FINGERS) d = smin(d, chain(x, y, z, pts, [r + 0.02, r, r, r * 0.9]), 0.09);
    return d;
};
const field = (x: number, y: number, z: number) =>
    smin(smin(dRest(x, y, z), dIndex(x, y, z), 0.13), dThumb(x, y, z), 0.16);

/** Naive surface nets: one soft skin over all those sticks. */
function skin(step: number) {
    const lo: P = [-1.55, -0.72, -1],
        hi: P = [1.98, 0.42, 0.86],
        n = lo.map((l, i) => Math.ceil((hi[i]! - l) / step) + 1) as P,
        at = (i: number, j: number, k: number) => i + n[0] * (j + n[1] * k),
        f = new Float32Array(n[0] * n[1] * n[2]),
        cell = new Int32Array(f.length).fill(-1),
        pos: number[] = [],
        idx: number[] = [];
    for (let k = 0; k < n[2]; k++)
        for (let j = 0; j < n[1]; j++)
            for (let i = 0; i < n[0]; i++)
                f[at(i, j, k)] = field(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step);
    for (let k = 0; k < n[2] - 1; k++)
        for (let j = 0; j < n[1] - 1; j++)
            for (let i = 0; i < n[0] - 1; i++) {
                let x = 0,
                    y = 0,
                    z = 0,
                    c = 0;
                for (let e = 0; e < 12; e++) {
                    // Edge e: axis e>>2, the other two offsets from its low bits.
                    const ax = e >> 2,
                        o: P = [0, 0, 0];
                    o[(ax + 1) % 3] = e & 1;
                    o[(ax + 2) % 3] = (e >> 1) & 1;
                    const a = f[at(i + o[0], j + o[1], k + o[2])]!,
                        q: P = [...o];
                    q[ax] = 1;
                    const b = f[at(i + q[0], j + q[1], k + q[2])]!;
                    if (a < 0 === b < 0) continue;
                    const t = a / (a - b);
                    x += o[0] + (ax === 0 ? t : 0);
                    y += o[1] + (ax === 1 ? t : 0);
                    z += o[2] + (ax === 2 ? t : 0);
                    c++;
                }
                if (!c) continue;
                cell[at(i, j, k)] = pos.length / 3;
                pos.push(
                    lo[0] + (i + x / c) * step,
                    lo[1] + (j + y / c) * step,
                    lo[2] + (k + z / c) * step
                );
            }
    for (let k = 1; k < n[2] - 1; k++)
        for (let j = 1; j < n[1] - 1; j++)
            for (let i = 1; i < n[0] - 1; i++) {
                const a = f[at(i, j, k)]! < 0;
                const quad = (b: boolean, p: number, q: number, r: number, s: number) => {
                    if (a === b || Math.min(p, q, r, s) < 0) return;
                    if (a) idx.push(p, q, r, p, r, s);
                    else idx.push(p, r, q, p, s, r);
                };
                quad(
                    f[at(i + 1, j, k)]! < 0,
                    cell[at(i, j - 1, k - 1)]!,
                    cell[at(i, j, k - 1)]!,
                    cell[at(i, j, k)]!,
                    cell[at(i, j - 1, k)]!
                );
                quad(
                    f[at(i, j + 1, k)]! < 0,
                    cell[at(i - 1, j, k - 1)]!,
                    cell[at(i - 1, j, k)]!,
                    cell[at(i, j, k)]!,
                    cell[at(i, j, k - 1)]!
                );
                quad(
                    f[at(i, j, k + 1)]! < 0,
                    cell[at(i - 1, j - 1, k)]!,
                    cell[at(i, j - 1, k)]!,
                    cell[at(i, j, k)]!,
                    cell[at(i - 1, j, k)]!
                );
            }
    return { pos, idx };
}
const ss = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

/** A gloved hand with a jointed index finger and thumb. Points along +X. */
export function pointingHand(low = false) {
    const { pos, idx } = skin(low ? 0.055 : 0.036),
        nor: number[] = [],
        si: number[] = [],
        sw: number[] = [],
        E = 0.01;
    for (let i = 0; i < pos.length; i += 3) {
        const x = pos[i]!,
            y = pos[i + 1]!,
            z = pos[i + 2]!,
            g = new Vector3(
                field(x + E, y, z) - field(x - E, y, z),
                field(x, y + E, z) - field(x, y - E, z),
                field(x, y, z + E) - field(x, y, z - E)
            ).normalize();
        nor.push(g.x, g.y, g.z);
        const r = dRest(x, y, z),
            f = dIndex(x, y, z),
            t = dThumb(x, y, z);
        if (t < r && t < f) {
            const w = ss(0, 0.14, r - t);
            si.push(0, 4, 0, 0);
            sw.push(1 - w, w, 0, 0);
        } else {
            const w = ss(0, 0.1, r - f) * ss(0.02, 0.2, x),
                a = ss(0.6, 0.84, x),
                b = ss(1.12, 1.36, x);
            si.push(0, 1, 2, 3);
            sw.push(1 - w, w * (1 - a), w * a * (1 - b), w * a * b);
        }
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new Float32BufferAttribute(nor, 3));
    geo.setAttribute("skinIndex", new Uint16BufferAttribute(si, 4));
    geo.setAttribute("skinWeight", new Float32BufferAttribute(sw, 4));
    geo.setIndex(idx);
    const glove = new MeshStandardMaterial({ color: "#f7f1e4", roughness: 0.62 }),
        ink = new MeshStandardMaterial({ color: "#2a211c", roughness: 0.8 }),
        cloth = new MeshStandardMaterial({ color: "#b3261e", roughness: 0.8 }),
        gold = new MeshStandardMaterial({ color: "#e0a93c", metalness: 0.9, roughness: 0.3 }),
        mesh = new SkinnedMesh(geo, glove),
        bones = Array.from({ length: 5 }, () => new Bone()) as [Bone, Bone, Bone, Bone, Bone],
        [root, i1, i2, i3, thumb] = bones;
    i1.position.set(0.1, 0.05, -0.34);
    i2.position.set(0.62, 0.02, 0);
    i3.position.set(0.52, -0.02, 0);
    thumb.position.set(-0.6, -0.1, -0.46);
    i1.add(i2);
    i2.add(i3);
    root.add(i1, thumb);
    mesh.add(root);
    mesh.updateMatrixWorld(true);
    mesh.bind(new Skeleton(bones));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    const all = new Group();
    all.add(mesh);
    // Three stitched darts on the back, the way every proper pointing hand has them.
    for (const z of [-0.2, 0.1, 0.4]) {
        const d = new Mesh(new CapsuleGeometry(0.026, 0.42, 4, 8).rotateZ(Math.PI / 2), ink);
        d.position.set(-0.5, 0.325, z);
        all.add(d);
    }
    const cuff = new Mesh(
            new LatheGeometry(
                [
                    [0.36, 0],
                    [0.5, -0.04],
                    [0.55, 0.02],
                    [0.6, 0.7],
                    [0.6, 0.76],
                    [0.5, 0.8],
                    [0, 0.8]
                ].map(([x, y]) => new Vector2(x, y)),
                40
            ).rotateZ(Math.PI / 2),
            cloth
        ),
        band = new Mesh(
            new CylinderGeometry(0.565, 0.572, 0.09, 40, 1, true).rotateZ(Math.PI / 2),
            gold
        );
    cuff.position.set(-1.22, 0, 0.05);
    band.position.set(-1.38, 0, 0.05);
    cuff.castShadow = true;
    all.add(cuff, band);
    for (const x of [-1.6, -1.82]) {
        const b = new Mesh(new CylinderGeometry(0.075, 0.075, 0.06, 20), gold);
        b.position.set(x, 0.6, 0.05);
        all.add(b);
    }
    return {
        object: all,
        /** 0 straight, 1 crooked ("come here"), 1.7 tucked into the fist. */
        curl(k: number) {
            i1.rotation.z = -0.75 * Math.max(0, k - 0.6) - 0.12 * k;
            i2.rotation.z = -1.15 * k;
            i3.rotation.z = -0.95 * k;
        },
        /** 0 along the hand, 1 cocked. */
        cock(k: number) {
            thumb.rotation.set(0, 1.05 * k, 0);
        }
    };
}
