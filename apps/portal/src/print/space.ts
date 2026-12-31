/** The little bit of 3D arithmetic. Matrices are column by column, turns are quaternions [x, y, z, w]. */
export type Vec = [number, number, number];
export type Turn = [number, number, number, number];
export type Matrix = Float32Array;

export const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export const turnX = (a: number): Turn => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
export const turnY = (a: number): Turn => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
export const turnZ = (a: number): Turn => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
export const turn = (first: Turn, ...rest: Turn[]): Turn =>
    rest.reduce<Turn>(
        ([ax, ay, az, aw], [bx, by, bz, bw]) => [
            aw * bx + ax * bw + ay * bz - az * by,
            aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw,
            aw * bw - ax * bx - ay * by - az * bz
        ],
        first
    );
export function between(a: Turn, b: Turn, k: number): Turn {
    const same = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
    const out = a.map((v, i) => lerp(v, b[i]! * same, k)) as Turn;
    const length = Math.hypot(...out);
    return out.map(v => v / length) as Turn;
}

export function place([x, y, z]: Vec, [a, b, c, d]: Turn, sx: number, sy = sx, sz = sx): Matrix {
    return new Float32Array([
        (1 - 2 * (b * b + c * c)) * sx,
        2 * (a * b + c * d) * sx,
        2 * (a * c - b * d) * sx,
        0,
        2 * (a * b - c * d) * sy,
        (1 - 2 * (a * a + c * c)) * sy,
        2 * (b * c + a * d) * sy,
        0,
        2 * (a * c + b * d) * sz,
        2 * (b * c - a * d) * sz,
        (1 - 2 * (a * a + b * b)) * sz,
        0,
        x,
        y,
        z,
        1
    ]);
}
export function times(a: Matrix, b: Matrix): Matrix {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 4; r++) {
            let sum = 0;
            for (let k = 0; k < 4; k++) sum += a[k * 4 + r]! * b[c * 4 + k]!;
            out[c * 4 + r] = sum;
        }
    }
    return out;
}
export const apply = (m: Matrix, [x, y, z]: Vec): Vec => [
    m[0]! * x + m[4]! * y + m[8]! * z + m[12]!,
    m[1]! * x + m[5]! * y + m[9]! * z + m[13]!,
    m[2]! * x + m[6]! * y + m[10]! * z + m[14]!
];

/** A value on a spring. It has weight: it starts slowly, may swing over and comes to rest. */
export class Spring {
    speed = 0;
    goal: number;
    constructor(
        public at: number,
        public stiff = 170,
        public damp = 21
    ) {
        this.goal = at;
    }
    jump(to: number) {
        this.at = this.goal = to;
        this.speed = 0;
    }
    /** Returns true while it moves. */
    step(dt: number, fine = 0.02) {
        // A long frame is cut into short steps, a stiff spring would fly away in one.
        const steps = Math.max(1, Math.ceil(dt / 0.009));
        const h = dt / steps;
        for (let i = 0; i < steps; i++) {
            this.speed += ((this.goal - this.at) * this.stiff - this.speed * this.damp) * h;
            this.at += this.speed * h;
        }
        if (Math.abs(this.goal - this.at) > fine || Math.abs(this.speed) > fine * 8) return true;
        this.at = this.goal;
        this.speed = 0;
        return false;
    }
}
