/**
 * A small rigid-body solver: one cube, a floor, an optional round wall. No three.js in here, so node can check it.
 *
 * Every screen runs the same throw, so the stepping only uses + - * / and sqrt, which are bit-exact everywhere.
 * Math.sin is not, that is why there is a tiny one below.
 *
 * The space is the thrower's own: they sit at +Z and throw towards -Z. Takes turn the result to the seat.
 */
import type { Throw } from "../../src/game/engine.ts";

export const HZ = 240;
export interface Body {
    /** Edge length. */ size: number;
    g: number;
    /** Friction. */ mu: number;
    /** Bounciness. */ rest: number;
    /** Inner radius of the round wall, 0 = none. */ wall: number;
    /** Longest throw we would ever show, in seconds. */ maxT: number;
    /** Hits below this speed do not bounce. */ dead: number;
    /** Extra loss of spin while touching something. */ drag: number;
}
export interface Start {
    p: number[];
    v: number[];
    q: number[];
    w: number[];
}
export interface Hit {
    t: number;
    x: number;
    y: number;
    z: number;
    /** Change of speed in units per second: how hard it was. */ j: number;
    wall: boolean;
}
export interface Path {
    /** x y z  qx qy qz qw, one row per 1/240 s. */ rows: Float64Array;
    n: number;
    /** Time it lies still. */ end: number;
    ok: boolean;
    hits: Hit[];
    /** Body axis that ends up on top: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z. */ up: number;
    /** The axis that was on top just before the last tumble. */ prev: number;
    /** When it tipped over for the last time, and how fast it was turning then. */ tip: number;
    tipSpeed: number;
    tumbles: number;
    /** Highest point it touched the wall at. */ wallY: number;
}

export const mulberry = (seed: number) => {
    let x = seed | 0;
    return () => {
        x = (x + 0x6d2b79f5) | 0;
        let t = Math.imul(x ^ (x >>> 15), 1 | x);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};
/** Good to 1e-9 for |x| < 1.6, and the same bits in every browser. */
export const sin = (x: number) => {
    const y = x * x;
    return (
        x *
        (1 -
            (y / 6) *
                (1 -
                    (y / 20) *
                        (1 -
                            (y / 42) *
                                (1 - (y / 72) * (1 - (y / 110) * (1 - (y / 156) * (1 - y / 210)))))))
    );
};
export const cos = (x: number) => 1 - 2 * sin(x / 2) ** 2;

/** An even random orientation. */
export function randomTurn(r: () => number) {
    for (;;) {
        const a = r() * 2 - 1,
            b = r() * 2 - 1,
            c = r() * 2 - 1,
            d = r() * 2 - 1,
            s = a * a + b * b + c * c + d * d;
        if (s > 1 || s < 0.05) continue;
        const l = Math.sqrt(s);
        return [a / l, b / l, c / l, d / l];
    }
}

const MAXC = 16;
/** contact: rx ry rz  nx ny nz  bounce jn jx jy jz */
const C = new Float64Array(MAXC * 11);

export function simulate(b: Body, s: Start): Path {
    const dt = 1 / HZ,
        h = b.size / 2,
        invI = 6 / (b.size * b.size),
        max = Math.floor(b.maxT * HZ);
    let [px, py, pz] = s.p as [number, number, number],
        [vx, vy, vz] = s.v as [number, number, number],
        [qx, qy, qz, qw] = s.q as [number, number, number, number],
        [wx, wy, wz] = s.w as [number, number, number];
    const rows = new Float64Array((max + 1) * 7),
        hits: Hit[] = [];
    let n = 0,
        still = 0,
        up = -1,
        prev = -1,
        tip = 0,
        tipSpeed = 0,
        tumbles = 0,
        wallY = 0,
        ok = false,
        touched = false;
    for (; n <= max; n++) {
        rows.set([px, py, pz, qx, qy, qz, qw], n * 7);
        // Rotation matrix.
        const a0 = 1 - 2 * (qy * qy + qz * qz),
            a1 = 2 * (qx * qy - qz * qw),
            a2 = 2 * (qx * qz + qy * qw),
            a3 = 2 * (qx * qy + qz * qw),
            a4 = 1 - 2 * (qx * qx + qz * qz),
            a5 = 2 * (qy * qz - qx * qw),
            a6 = 2 * (qx * qz - qy * qw),
            a7 = 2 * (qy * qz + qx * qw),
            a8 = 1 - 2 * (qx * qx + qy * qy);
        // Which face looks up?
        const ax = Math.abs(a3),
            ay = Math.abs(a4),
            az = Math.abs(a5),
            most = Math.max(ax, ay, az);
        const now = most === ax ? (a3 > 0 ? 0 : 1) : most === ay ? (a4 > 0 ? 2 : 3) : a5 > 0 ? 4 : 5;
        if (now !== up) {
            if (touched) {
                tumbles++;
                prev = up;
                tip = n * dt;
                tipSpeed = Math.sqrt(wx * wx + wy * wy + wz * wz);
            }
            up = now;
        }
        const e = vx * vx + vy * vy + vz * vz + (wx * wx + wy * wy + wz * wz) * h * h;
        if (most > 0.99985 && e < 0.012 * b.size * b.size && py < h * 1.02) still++;
        else still = 0;
        if (still > 5) {
            ok = true;
            break;
        }

        vy -= b.g * dt;
        // Corners are enough: a box inside a round wall always touches it with a corner first.
        let c = 0;
        for (let i = 0; i < 8 && c < MAXC - 1; i++) {
            const lx = i & 1 ? h : -h,
                ly = i & 2 ? h : -h,
                lz = i & 4 ? h : -h;
            const rx = a0 * lx + a1 * ly + a2 * lz,
                ry = a3 * lx + a4 * ly + a5 * lz,
                rz = a6 * lx + a7 * ly + a8 * lz;
            const wyp = py + ry;
            for (let k = 0; k < 2; k++) {
                let nx = 0,
                    ny = 1,
                    nz = 0,
                    pen = -wyp;
                if (k) {
                    if (!b.wall) break;
                    const X = px + rx,
                        Z = pz + rz,
                        d = Math.sqrt(X * X + Z * Z);
                    pen = d - b.wall;
                    if (pen < -0.2 * b.size) break;
                    nx = -X / d;
                    ny = 0;
                    nz = -Z / d;
                } else if (pen < -0.2 * b.size) continue;
                const cx = vx + wy * rz - wz * ry,
                    cy = vy + wz * rx - wx * rz,
                    cz = vz + wx * ry - wy * rx,
                    vn = cx * nx + cy * ny + cz * nz;
                // A fast corner may cross half a step's way early rather than sink in half a step's way late.
                if (pen < Math.min(0, vn * dt * 0.5)) continue;
                if (k && wyp > wallY) wallY = wyp;
                // Pushes out of the floor gently enough that nobody sees it.
                const push = Math.min(1.2 * b.size, Math.max(0, pen - 0.0015 * b.size) * HZ * 0.12);
                C.set(
                    [
                        rx,
                        ry,
                        rz,
                        nx,
                        ny,
                        nz,
                        Math.max(push, vn < -b.dead ? -b.rest * vn : 0),
                        0,
                        0,
                        0,
                        0
                    ],
                    c++ * 11
                );
            }
        }
        if (c) {
            const v0x = vx,
                v0y = vy,
                v0z = vz;
            touched = true;
            for (let it = 0; it < 7; it++)
                for (let i = 0; i < c; i++) {
                    const o = i * 11,
                        rx = C[o]!,
                        ry = C[o + 1]!,
                        rz = C[o + 2]!,
                        nx = C[o + 3]!,
                        ny = C[o + 4]!,
                        nz = C[o + 5]!;
                    // Normal.
                    let ux = vx + wy * rz - wz * ry,
                        uy = vy + wz * rx - wx * rz,
                        uz = vz + wx * ry - wy * rx;
                    const vn = ux * nx + uy * ny + uz * nz,
                        kx = ry * nz - rz * ny,
                        ky = rz * nx - rx * nz,
                        kz = rx * ny - ry * nx;
                    const old = C[o + 7]!,
                        jn = Math.max(
                            0,
                            old + (C[o + 6]! - vn) / (1 + invI * (kx * kx + ky * ky + kz * kz))
                        ),
                        d = jn - old;
                    C[o + 7] = jn;
                    vx += d * nx;
                    vy += d * ny;
                    vz += d * nz;
                    wx += invI * d * kx;
                    wy += invI * d * ky;
                    wz += invI * d * kz;
                    // Friction, along whatever way the corner slides.
                    ux = vx + wy * rz - wz * ry;
                    uy = vy + wz * rx - wx * rz;
                    uz = vz + wx * ry - wy * rx;
                    const un = ux * nx + uy * ny + uz * nz;
                    ux -= un * nx;
                    uy -= un * ny;
                    uz -= un * nz;
                    const sl = Math.sqrt(ux * ux + uy * uy + uz * uz);
                    if (sl < 1e-9) continue;
                    const tx = ux / sl,
                        ty = uy / sl,
                        tz = uz / sl,
                        mx = ry * tz - rz * ty,
                        my = rz * tx - rx * tz,
                        mz = rx * ty - ry * tx,
                        jt = -sl / (1 + invI * (mx * mx + my * my + mz * mz));
                    let fx = C[o + 8]! + jt * tx,
                        fy = C[o + 9]! + jt * ty,
                        fz = C[o + 10]! + jt * tz;
                    const f = Math.sqrt(fx * fx + fy * fy + fz * fz),
                        lim = b.mu * jn;
                    if (f > lim) {
                        const k = f > 0 ? lim / f : 0;
                        fx *= k;
                        fy *= k;
                        fz *= k;
                    }
                    const dx = fx - C[o + 8]!,
                        dy = fy - C[o + 9]!,
                        dz = fz - C[o + 10]!;
                    C[o + 8] = fx;
                    C[o + 9] = fy;
                    C[o + 10] = fz;
                    vx += dx;
                    vy += dy;
                    vz += dz;
                    wx += invI * (ry * dz - rz * dy);
                    wy += invI * (rz * dx - rx * dz);
                    wz += invI * (rx * dy - ry * dx);
                }
            const k = 1 - b.drag * dt;
            wx *= k;
            wy *= k;
            wz *= k;
            const jx = vx - v0x,
                jy = vy - v0y,
                jz = vz - v0z,
                j = Math.sqrt(jx * jx + jy * jy + jz * jz);
            if (j > 0.9 * Math.sqrt(b.size)) {
                let hx = 0,
                    hy = 0,
                    hz = 0,
                    sum = 0,
                    wall = 0;
                for (let i = 0; i < c; i++) {
                    const o = i * 11,
                        m = C[o + 7]!;
                    sum += m;
                    hx += (px + C[o]!) * m;
                    hy += (py + C[o + 1]!) * m;
                    hz += (pz + C[o + 2]!) * m;
                    if (C[o + 4] === 0) wall += m;
                }
                const t = n * dt,
                    last = hits[hits.length - 1];
                // One knock often spans a few steps.
                if (last && t - last.t < 0.03 && last.wall === wall > sum / 2)
                    last.j = Math.max(last.j, j);
                else if (sum > 0)
                    hits.push({ t, x: hx / sum, y: hy / sum, z: hz / sum, j, wall: wall > sum / 2 });
            }
        }
        px += vx * dt;
        py += vy * dt;
        pz += vz * dt;
        const hd = dt / 2,
            ex = qx + hd * (wx * qw + wy * qz - wz * qy),
            ey = qy + hd * (wy * qw + wz * qx - wx * qz),
            ez = qz + hd * (wz * qw + wx * qy - wy * qx),
            ew = qw - hd * (wx * qx + wy * qy + wz * qz),
            l = Math.sqrt(ex * ex + ey * ey + ez * ez + ew * ew);
        qx = ex / l;
        qy = ey / l;
        qz = ez / l;
        qw = ew / l;
    }
    n = Math.min(n, max);
    return { rows, n, end: n / HZ, ok, hits, up, prev, tip, tipSpeed, tumbles, wallY };
}

/** Where the pips sit on the body: +x 1, -x 6, +y 2, -y 5, +z 3, -z 4, the same as the plain base die. */
export const FACES = [1, 6, 2, 5, 3, 4] as const;
const AXES = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1]
] as const;

/**
 * The honest trick. The body does not know which face is which, so before the throw starts we pick how the pips are
 * painted on it: a turn L with (body * L) showing `die` on top at the end. Four turns do that. We take the one where
 * the face it tips over from is as `cruel` as possible.
 */
export function relabel(up: number, prev: number, die: number, cruel: (face: number) => number) {
    let best: number[] = [0, 0, 0, 1],
        score = -Infinity;
    const want = AXES[up]!,
        from = AXES[FACES.indexOf(die as 1)]!;
    const s = Math.SQRT1_2,
        all: number[][] = [];
    for (const a of [
        [0, 0, 0, 1],
        [s, 0, 0, s],
        [1, 0, 0, 0],
        [-s, 0, 0, s],
        [0, 0, s, s],
        [0, 0, -s, s]
    ])
        for (const b of [
            [0, 0, 0, 1],
            [0, s, 0, s],
            [0, 1, 0, 0],
            [0, -s, 0, s]
        ])
            all.push(mul(a, b));
    for (const q of all) {
        const r = turn(q, from);
        if (r[0]! * want[0] + r[1]! * want[1] + r[2]! * want[2] < 0.9) continue;
        let sc = 0;
        if (prev >= 0 && prev >> 1 !== up >> 1) {
            const p = AXES[prev]!,
                back = turn([-q[0]!, -q[1]!, -q[2]!, q[3]!], p);
            const f =
                FACES[AXES.findIndex(x => x[0] * back[0]! + x[1] * back[1]! + x[2] * back[2]! > 0.9)];
            sc = f ? cruel(f) : 0;
        }
        if (sc > score) {
            score = sc;
            best = q;
        }
    }
    return best;
}
export const mul = (a: readonly number[], b: readonly number[]) => {
    const [ax, ay, az, aw] = a as [number, number, number, number],
        [bx, by, bz, bw] = b as [number, number, number, number];
    return [
        ax * bw + aw * bx + ay * bz - az * by,
        ay * bw + aw * by + az * bx - ax * bz,
        az * bw + aw * bz + ax * by - ay * bx,
        aw * bw - ax * bx - ay * by - az * bz
    ];
};
export const turn = (q: readonly number[], v: readonly number[]) => {
    const r = mul(mul(q, [v[0]!, v[1]!, v[2]!, 0]), [-q[0]!, -q[1]!, -q[2]!, q[3]!]);
    return [r[0]!, r[1]!, r[2]!];
};

export interface Roll {
    die: number;
    before: number;
    bust: boolean;
    seed: number;
    throw: Throw;
}
export interface Plan {
    path: Path;
    /** Body to pips. */ label: number[];
    /** 0..1, the odds this throw had of killing. */ risk: number;
    /** How many throws we looked at. */ tried: number;
}
/** Look at a fixed number of possible throws and keep the best. Same input, same answer, on every screen. */
function search(
    b: Body,
    e: Roll,
    risk: number,
    tries: number,
    start: (r: () => number, body: Body) => Start,
    judge: (p: Path) => number
): Plan {
    const r = mulberry(e.seed);
    let best: Path | null = null,
        score = -Infinity,
        i = 0;
    for (; i < tries || (!Number.isFinite(score) && i < tries * 6); i++) {
        const body = { ...b, mu: b.mu * (0.8 + r() * 0.5), rest: b.rest * (0.7 + r() * 0.6) };
        const p = simulate(body, start(r, body)),
            s = p.ok ? judge(p) : -Infinity;
        if (s > score || !best) {
            best = p;
            score = s;
        }
    }
    const cruel = (f: number) => {
        const kills = f !== 3 && e.before + f > 15;
        // It nearly was the other thing.
        return e.bust ? (kills ? -f : f === 3 ? 9 : 7 - f) : kills ? f : f / 10;
    };
    return { path: best!, label: relabel(best!.up, best!.prev, e.die, cruel), risk, tried: i };
}
const at = (p: Path, i: number, k: number) => p.rows[i * 7 + k]!;

// ---------------------------------------------------------------------------------------------- Bone
export const BONE: Body = {
    size: 1,
    g: 70,
    mu: 0.36,
    rest: 0.42,
    wall: 4.6,
    maxT: 2.4,
    dead: 1.6,
    drag: 1.2
};
export const RIM = 0.8;
/** Everything up to the first knock depends on the throw alone, so my own die can fly before the server answers. */
export function boneLaunch(t: Throw) {
    const v = 8 + t.power * 8;
    return {
        p: [sin(t.angle) * 0.5, 1.25, 3.45],
        v: [sin(t.angle) * v, 1.2 - t.power * 1.6, -cos(t.angle) * v]
    };
}
export function planBone(e: Roll, risk: number): Plan {
    const L = boneLaunch(e.throw),
        dir = [sin(e.throw.angle), -cos(e.throw.angle)] as const;
    return search(
        BONE,
        e,
        risk,
        risk > 0 ? 48 : 30,
        r => {
            const roll = 13 + e.throw.power * 9 + r() * 5;
            return {
                ...L,
                q: randomTurn(r),
                w: [
                    dir[1] * roll + (r() - 0.5) * 9,
                    e.throw.spin * 15 + (r() - 0.5) * 5,
                    -dir[0] * roll + (r() - 0.5) * 9
                ]
            };
        },
        p => {
            const x = at(p, p.n, 0),
                z = at(p, p.n, 2),
                far = Math.sqrt(x * x + z * z);
            // Things to avoid: a corner above the rim, ending where the rim hides it, hardly rolling at all.
            const lazy =
                Math.max(0, 2 - p.tumbles) * 2 +
                Math.max(0, p.wallY - RIM - 0.08) * 60 +
                Math.max(0, far - 3.4) * 20;
            if (risk === 0)
                return -Math.abs(p.end - 0.88) * 5 + Math.min(p.tumbles, 5) * 0.12 - far * 0.14 - lazy;
            // Nerves want a late last tumble that almost stops on its edge.
            return (
                -Math.abs(p.end - 1.25) * 0.8 -
                p.tipSpeed * 0.16 -
                (p.end - p.tip) * 1.2 +
                Math.min(p.tumbles, 6) * 0.08 -
                far * 0.14 -
                lazy
            );
        }
    );
}

/** How fast time runs at each moment of a throw: real, until the last tumble hangs on its edge. */
export function edgeRate(plan: Plan, bust: boolean, longest: number) {
    const { risk, path } = plan;
    if (risk <= 0) return () => 1;
    const a = path.tip - 0.2 - 0.12 * risk,
        b = path.tip - 0.015,
        c = path.tip + (bust ? 0.05 : 0.1);
    const make = (slow: number) => (t: number) => {
        if (t < a || t > c + 0.08) return 1;
        if (t < b) return 1 + (slow - 1) * Math.min(1, (t - a) / (0.35 * (b - a)));
        if (t < c) return slow;
        return slow + (1 - slow) * ((t - c) / 0.08);
    };
    // As slow as the odds deserve, but the table must not wait longer than this.
    let slow = 0.42 - 0.3 * risk;
    while (slow < 1 && showTime(path, make(slow)) > longest) slow += 0.03;
    return make(Math.min(1, slow));
}
export const boneRate = (plan: Plan, bust: boolean) => edgeRate(plan, bust, 2.6);
/** Real seconds a throw takes on screen. */
export function showTime(path: Path, rate: (t: number) => number) {
    let s = 0;
    for (let t = 0; t < path.end; ) {
        t += rate(t) / 240;
        s += 1 / 240;
    }
    return s;
}

// -------------------------------------------------------------------------------------------- Becher
export const CUP: Body = {
    size: 0.9,
    g: 62,
    mu: 0.42,
    rest: 0.38,
    wall: 1.06,
    maxT: 1.6,
    dead: 1.6,
    drag: 1.4
};
/** The die is still thrown honestly under there: you hear it, and the cup twitches where it hits. */
export function planCup(e: Roll, risk: number): Plan {
    return search(
        CUP,
        e,
        risk,
        30,
        r => ({
            p: [(r() - 0.5) * 0.3, 1.0, (r() - 0.5) * 0.3],
            v: [
                sin(e.throw.angle) * 4 + (r() - 0.5) * 4,
                -3,
                -cos(e.throw.angle) * 4 + (r() - 0.5) * 4
            ],
            q: randomTurn(r),
            w: [(r() - 0.5) * 40, (r() - 0.5) * 20 + e.throw.spin * 14, (r() - 0.5) * 40]
        }),
        p => -Math.abs(p.end - (risk > 0 ? 0.75 : 0.34)) * 3 + Math.min(p.tumbles, 4) * 0.1
    );
}
/** The beats of the ritual in ms: slam, breath, a crack of light, lift. */
export function cupBeats(risk: number, end: number) {
    return risk > 0
        ? {
              shake: 160,
              slam: 170,
              breath: end * 1000 + 120 + 300 * risk,
              peek: 160 + 460 * risk,
              lift: 260
          }
        : { shake: 90, slam: 130, breath: Math.max(300, end * 1000 + 30), peek: 0, lift: 250 };
}
/** Where the cup comes down, in the thrower's space. */
export function cupSpot(t: Throw) {
    const d = 1.3 + t.power * 3.2,
        x = sin(t.angle) * d,
        z = 3.4 - cos(t.angle) * d,
        // The whole mouth has to stay on the table.
        k = Math.min(1, 3.4 / Math.sqrt(x * x + z * z));
    return [x * k, z * k] as const;
}

// -------------------------------------------------------------------------------------------- Trumm
export const TRUMM: Body = {
    size: 3.3,
    g: 88,
    mu: 0.55,
    rest: 0.2,
    wall: 0,
    maxT: 2.4,
    dead: 3,
    drag: 1
};
/** Where a player stands, seen from the middle. It lands on them if they are done for. */
export const TRUMM_SEAT = 6.3;
export function planTrumm(e: Roll, risk: number): Plan {
    const plan = search(
        TRUMM,
        e,
        risk,
        risk > 0 ? 60 : 30,
        r => {
            // It went up spinning backwards, so when it bites it comes back towards whoever threw it.
            const back = e.bust ? 8 + r() * 10 : (r() - 0.35) * 9;
            return {
                p: [0, 11, 0],
                v: [(r() - 0.5) * (e.bust ? 1.5 : 4), -34, back],
                q: randomTurn(r),
                w: [back * 0.35 + (r() - 0.5) * 5, e.throw.spin * 3 + (r() - 0.5) * 2, (r() - 0.5) * 5]
            };
        },
        p => {
            const f = p.hits[0]!,
                n = p.n,
                dx = Math.abs(at(p, n, 0) - f.x),
                dz = at(p, n, 2) - f.z;
            if (e.bust)
                // At least one full tumble towards them, the last one as slow as it gets.
                return (
                    -Math.max(0, 3.2 - dz) * 6 -
                    Math.max(0, dz - 6.5) * 4 -
                    Math.max(0, dx - 1) * 3 -
                    (p.tumbles ? 0 : 6) -
                    p.tipSpeed * 0.4 -
                    Math.abs(p.end - 1) -
                    (p.end - p.tip)
                );
            return (
                -Math.max(0, Math.sqrt(dx * dx + dz * dz) - 2.6) * 5 -
                Math.abs(p.end - (risk > 0 ? 1.05 : 0.62)) * 3 +
                Math.min(p.tumbles, 3) * (risk > 0 ? 1.2 : 0.5) -
                (risk > 0 ? p.tipSpeed * 0.3 : 0)
            );
        }
    );
    // The ground is the same everywhere, so the whole fall may be moved sideways to end where it should.
    const p = plan.path,
        r = mulberry(e.seed ^ 77),
        x =
            (r() - 0.5) * (e.bust ? 0.5 : 1.8) +
            (e.bust ? 0 : sin(e.throw.angle) * 0.6) -
            at(p, p.n, 0),
        z = (e.bust ? TRUMM_SEAT - 0.35 : (r() - 0.5) * 1.8 - e.throw.power * 0.6) - at(p, p.n, 2);
    for (let i = 0; i <= p.n; i++) {
        p.rows[i * 7]! += x;
        p.rows[i * 7 + 2]! += z;
    }
    for (const h of p.hits) {
        h.x += x;
        h.z += z;
    }
    return plan;
}
/** Beats before it comes down, in ms: up and out of sight, then nothing but a growing shadow. */
export const trummBeats = (risk: number) => ({ up: 230, sky: risk > 0 ? 220 + 480 * risk : 40 });
/** How long the ground must wait for each part, and how slow the last tumble may get. */
export const trummRate = (plan: Plan, bust: boolean) => edgeRate(plan, bust, 1.85);
