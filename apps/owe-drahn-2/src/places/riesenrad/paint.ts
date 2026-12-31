/** Everything outside the windows is one painted mesh: each corner knows its colour in the evening sun and at dusk. */
import {
    BufferAttribute,
    BufferGeometry,
    Color,
    DoubleSide,
    IcosahedronGeometry,
    Matrix4,
    ShaderMaterial,
    Vector3
} from "three";
import { clamp } from "../kit.ts";

type P3 = [number, number, number];
export interface Coat {
    /** Colour once the lights are on, may be brighter than white. Without it things only get dark. */ night?: P3;
    /** Its own light by day too: sky, water, clouds. */ flat?: boolean;
    /** Light shines through it: leaves, canvas. */ thin?: number;
}
const SUN = new Vector3(-0.76, 0.6, 0.18).normalize(),
    HAZE = new Color("#eadbb6"),
    known = new Map<string, Color>(),
    colour = (c: string) => {
        let k = known.get(c);
        if (!k) known.set(c, (k = new Color(c)));
        return k;
    };
const unit = new Map<number, { p: Vector3[]; ix: number[] }>();
function ball(detail: number) {
    let b = unit.get(detail);
    if (!b) {
        const g = new IcosahedronGeometry(1, detail),
            at = g.getAttribute("position");
        b = { p: [], ix: [] };
        for (let i = 0; i < at.count; i++) {
            b.p.push(new Vector3().fromBufferAttribute(at, i));
            b.ix.push(i);
        }
        g.dispose();
        unit.set(detail, b);
    }
    return b;
}
const A = new Vector3(),
    B = new Vector3(),
    N = new Vector3(),
    V = new Vector3(),
    H = new Color();

export class Painter {
    private pos: number[] = [];
    private day: number[] = [];
    private dusk: number[] = [];
    readonly m = new Matrix4();
    /** 0..1: how much air lies in between. */ haze = 0;

    private vertex(p: Vector3, n: Vector3, c: Color, o: Coat) {
        this.pos.push(p.x, p.y, p.z);
        let r = c.r,
            g = c.g,
            b = c.b;
        if (!o.flat) {
            const d = n.dot(SUN),
                l = o.thin ? Math.max(d, Math.abs(d) * o.thin, o.thin * 0.4) : Math.max(0, d),
                up = 0.62 + 0.38 * n.y;
            r *= 0.36 * up + 1.5 * l;
            g *= 0.47 * up + 1.12 * l;
            b *= 0.66 * up + 0.66 * l;
        }
        const h = this.haze;
        this.day.push(r + (HAZE.r - r) * h, g + (HAZE.g - g) * h, b + (HAZE.b - b) * h);
        const q = o.night;
        if (q) this.dusk.push(q[0], q[1], q[2]);
        else {
            const up = 0.6 + 0.4 * n.y;
            this.dusk.push(
                (c.r * 0.09 * up + 0.006) * (1 - h) + 0.09 * h,
                (c.g * 0.12 * up + 0.01) * (1 - h) + 0.12 * h,
                (c.b * 0.24 * up + 0.022) * (1 - h) + 0.22 * h
            );
        }
    }
    /** Flat and convex, seen from the side where the corners run anticlockwise. */
    poly(ps: P3[], c: string, o: Coat = {}) {
        const q = ps.map(p => new Vector3(...p).applyMatrix4(this.m)),
            k = colour(c);
        N.crossVectors(A.subVectors(q[1]!, q[0]!), B.subVectors(q[2]!, q[0]!)).normalize();
        for (let i = 2; i < q.length; i++)
            for (const v of [q[0]!, q[i - 1]!, q[i]!]) this.vertex(v, N, k, o);
    }
    /** A piece of flat ground, coloured corner by corner. */
    field(x0: number, x1: number, dz: number, hue: (x: number, z: number, c: Color) => Color) {
        N.set(0, 1, 0).transformDirection(this.m);
        for (const [x, z] of [
            [x0, dz],
            [x1, dz],
            [x1, -dz],
            [x0, dz],
            [x1, -dz],
            [x0, -dz]
        ] as const)
            this.vertex(V.set(x, 0, z).applyMatrix4(this.m), N, hue(x, z, H), {});
    }
    /** One dab of paint: a slanted leaf shape at p, lit as the ball it sits on. */
    dab(p: P3, a: P3, b: P3, n: P3, c: string) {
        const k = colour(c);
        N.set(...n).transformDirection(this.m);
        for (const [u, v] of [
            [-1, -0.2],
            [0.1, -1],
            [1, 0.15],
            [-1, -0.2],
            [1, 0.15],
            [-0.15, 1]
        ] as const)
            this.vertex(
                V.set(
                    p[0] + a[0] * u + b[0] * v,
                    p[1] + a[1] * u + b[1] * v,
                    p[2] + a[2] * u + b[2] * v
                ).applyMatrix4(this.m),
                N,
                k,
                {}
            );
    }
    /** Standing on y, without a bottom. */
    box(
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
        c: string,
        top = c,
        o: Coat = {}
    ) {
        const a = x - w / 2,
            b = x + w / 2,
            e = z - d / 2,
            f = z + d / 2,
            t = y + h;
        this.poly(
            [
                [a, y, f],
                [b, y, f],
                [b, t, f],
                [a, t, f]
            ],
            c,
            o
        );
        this.poly(
            [
                [a, y, e],
                [a, y, f],
                [a, t, f],
                [a, t, e]
            ],
            c,
            o
        );
        this.poly(
            [
                [b, y, f],
                [b, y, e],
                [b, t, e],
                [b, t, f]
            ],
            c,
            o
        );
        this.poly(
            [
                [a, t, f],
                [b, t, f],
                [b, t, e],
                [a, t, e]
            ],
            top,
            o
        );
    }
    /** Round things: towers, roofs, tents. Colours go round in turns. */
    drum(
        x: number,
        y: number,
        z: number,
        r0: number,
        r1: number,
        h: number,
        n: number,
        cs: string[],
        o: Coat = {}
    ) {
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2,
                b = ((i + 1) / n) * Math.PI * 2,
                p = (r: number, k: number, yy: number): P3 => [
                    x + Math.sin(k) * r,
                    yy,
                    z + Math.cos(k) * r
                ],
                c = cs[i % cs.length]!;
            if (r1 < 0.001) this.poly([p(r0, a, y), p(r0, b, y), [x, y + h, z]], c, o);
            else if (r0 < 0.001) this.poly([[x, y, z], p(r1, b, y + h), p(r1, a, y + h)], c, o);
            else this.poly([p(r0, a, y), p(r0, b, y), p(r1, b, y + h), p(r1, a, y + h)], c, o);
        }
    }
    blob(x: number, y: number, z: number, r: number, sy: number, c: string, detail = 1, o: Coat = {}) {
        const { p } = ball(detail),
            k = colour(c);
        for (const v of p) {
            V.set(v.x * r + x, v.y * r * sy + y, v.z * r + z).applyMatrix4(this.m);
            N.set(v.x, v.y / sy, v.z).transformDirection(this.m);
            this.vertex(V, N, k, o);
        }
    }
    /** A strut between two points, square, w thick. */
    bar(a: P3, b: P3, w: number, c: string, o: Coat = {}) {
        A.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
        const side = new Vector3()
                .crossVectors(A, Math.abs(A.y) > 0.9 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0))
                .normalize()
                .multiplyScalar(w / 2),
            up = new Vector3()
                .crossVectors(side, A)
                .normalize()
                .multiplyScalar(w / 2),
            at = (p: P3, s: number, u: number): P3 => [
                p[0] + side.x * s + up.x * u,
                p[1] + side.y * s + up.y * u,
                p[2] + side.z * s + up.z * u
            ];
        for (const [s0, u0, s1, u1] of [
            [-1, 1, 1, 1],
            [1, 1, 1, -1],
            [-1, -1, -1, 1]
        ] as const)
            this.poly([at(a, s0, u0), at(a, s1, u1), at(b, s1, u1), at(b, s0, u0)], c, o);
    }
    /** A lamp: hardly there by day. */
    bulb(x: number, y: number, z: number, r: number, night: P3 = [3.2, 1.9, 0.7]) {
        const o: Coat = { night, flat: true };
        this.drum(x, y - r, z, 0, r, r, 4, ["#f3e3bd"], o);
        this.drum(x, y, z, r, 0, r, 4, ["#fff3d2"], o);
    }
    mesh() {
        const g = new BufferGeometry(),
            set = (k: string, a: number[]) =>
                g.setAttribute(k, new BufferAttribute(new Float32Array(a), 3));
        set("position", this.pos);
        set("day", this.day);
        set("dusk", this.dusk);
        this.pos = [];
        this.day = [];
        this.dusk = [];
        return g;
    }
}
export const air = () =>
    new ShaderMaterial({
        side: DoubleSide,
        uniforms: { k: { value: 0 }, light: { value: new Color(1, 1, 1) } },
        vertexShader: `attribute vec3 day,dusk;uniform float k;uniform vec3 light;varying vec3 c,w;
void main(){c=mix(day*light,dusk,k);vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}`,
        fragmentShader: `varying vec3 c,w;void main(){if(w.z>-7.95&&abs(w.x)<10.7&&w.z<10.)discard;gl_FragColor=vec4(c,1.);}`
    });
export const lit = (k: number): P3 => [2.6 * k, 1.5 * k, clamp(0.5 * k)];
