/** Shared workshop for the three worlds: noise, procedural materials, screw geometry, framing, count easing. */
import {
    BufferAttribute,
    BufferGeometry,
    CanvasTexture,
    Color,
    CylinderGeometry,
    DataTexture,
    LatheGeometry,
    LinearFilter,
    LinearMipmapLinearFilter,
    Matrix4,
    Object3D,
    PMREMGenerator,
    Quaternion,
    RepeatWrapping,
    RGBAFormat,
    Scene,
    SRGBColorSpace,
    Vector2,
    Vector3,
    type Texture
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Ctx } from "../stage/act.ts";
import type { Shot } from "../stage/rig.ts";

export const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (a: number, b: number, x: number) => {
    const k = clamp((x - a) / (b - a));
    return k * k * (3 - 2 * k);
};
export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

export function rng(seed: number) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const LAT = new Float32Array(65536);
{
    const r = rng(11);
    for (let i = 0; i < 65536; i++) LAT[i] = r();
}
/** Value noise 0..1 on a 256 lattice. */
export function noise(x: number, y: number) {
    const xi = Math.floor(x),
        yi = Math.floor(y);
    let fx = x - xi,
        fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = xi & 255,
        b = (xi + 1) & 255,
        c = (yi & 255) << 8,
        d = ((yi + 1) & 255) << 8;
    const p = LAT[c + a]!,
        q = LAT[c + b]!,
        r = LAT[d + a]!,
        s = LAT[d + b]!;
    return p + (q - p) * fx + (r + (s - r) * fx - p - (q - p) * fx) * fy;
}
export const fbm = (x: number, y: number) =>
    noise(x, y) * 0.55 +
    noise(x * 2.1 + 9, y * 2.1 + 4) * 0.28 +
    noise(x * 4.3 + 3, y * 4.3 + 7) * 0.17;

/** A picture in the making: colour 0..1 and a height field, painted together so carving shades itself. */
export class Slab {
    readonly rgb: Float32Array;
    readonly h: Float32Array;
    readonly rough: Float32Array;
    constructor(
        readonly w: number,
        readonly d: number
    ) {
        this.rgb = new Float32Array(w * d * 3);
        this.h = new Float32Array(w * d);
        this.rough = new Float32Array(w * d).fill(0.6);
    }
    /** Fill from a function of pixel coordinates. */
    each(fn: (x: number, y: number, i: number) => void) {
        for (let y = 0, i = 0; y < this.d; y++) for (let x = 0; x < this.w; x++, i++) fn(x, y, i);
        return this;
    }
    /** Draw a mask with canvas, then apply it per pixel. `soft` blurs it, which turns a flat cut into a V groove. */
    stamp(
        draw: (g: CanvasRenderingContext2D) => void,
        soft: number,
        apply: (k: number, i: number, raw: number) => void
    ) {
        const c = Object.assign(document.createElement("canvas"), { width: this.w, height: this.d }),
            g = c.getContext("2d", { willReadFrequently: true })!;
        g.fillStyle = g.strokeStyle = "#fff";
        g.lineCap = g.lineJoin = "round";
        draw(g);
        const px = g.getImageData(0, 0, this.w, this.d).data,
            raw = new Float32Array(this.w * this.d);
        for (let i = 0; i < raw.length; i++) raw[i] = px[i * 4 + 3]! / 255;
        const m = soft > 0 ? blur(blur(raw, this.w, this.d, soft), this.w, this.d, soft) : raw;
        for (let i = 0; i < m.length; i++) if (m[i]! > 0.002 || raw[i]! > 0) apply(m[i]!, i, raw[i]!);
        return this;
    }
    tint(i: number, r: number, g: number, b: number, k: number) {
        const j = i * 3,
            c = this.rgb;
        c[j]! += (r - c[j]!) * k;
        c[j + 1]! += (g - c[j + 1]!) * k;
        c[j + 2]! += (b - c[j + 2]!) * k;
    }
    scale(i: number, k: number) {
        const j = i * 3;
        this.rgb[j]! *= k;
        this.rgb[j + 1]! *= k;
        this.rgb[j + 2]! *= k;
    }
    private tex(data: Uint8Array<ArrayBuffer>, srgb: boolean, wrap: boolean) {
        const t = new DataTexture(data, this.w, this.d, RGBAFormat);
        // Row 0 is the top of the picture, as with a canvas.
        t.flipY = false;
        t.magFilter = LinearFilter;
        t.minFilter = LinearMipmapLinearFilter;
        t.generateMipmaps = true;
        t.anisotropy = 8;
        if (srgb) t.colorSpace = SRGBColorSpace;
        if (wrap) t.wrapS = t.wrapT = RepeatWrapping;
        t.needsUpdate = true;
        return t;
    }
    /** Colour, tangent-space normals and roughness. */
    bake(bump: number, wrap = false) {
        const { w, d, h, rgb, rough } = this,
            n = w * d,
            map = new Uint8Array(n * 4),
            nor = new Uint8Array(n * 4),
            rou = new Uint8Array(n * 4);
        for (let y = 0, i = 0; y < d; y++)
            for (let x = 0; x < w; x++, i++) {
                const j = i * 4;
                map[j] = clamp(rgb[i * 3]!) * 255;
                map[j + 1] = clamp(rgb[i * 3 + 1]!) * 255;
                map[j + 2] = clamp(rgb[i * 3 + 2]!) * 255;
                map[j + 3] = 255;
                const xl = wrap ? (x + w - 1) % w : Math.max(0, x - 1),
                    xr = wrap ? (x + 1) % w : Math.min(w - 1, x + 1),
                    yu = (wrap ? (y + d - 1) % d : Math.max(0, y - 1)) * w,
                    yd = (wrap ? (y + 1) % d : Math.min(d - 1, y + 1)) * w;
                const dx = (h[y * w + xl]! - h[y * w + xr]!) * bump,
                    dy = (h[yu + x]! - h[yd + x]!) * bump,
                    l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
                nor[j] = (dx * l * 0.5 + 0.5) * 255;
                nor[j + 1] = (dy * l * 0.5 + 0.5) * 255;
                nor[j + 2] = (l * 0.5 + 0.5) * 255;
                nor[j + 3] = 255;
                rou[j] = 255;
                rou[j + 1] = clamp(rough[i]!) * 255;
                rou[j + 2] = 0;
                rou[j + 3] = 255;
            }
        return {
            map: this.tex(map, true, wrap),
            normalMap: this.tex(nor, false, wrap),
            roughnessMap: this.tex(rou, false, wrap)
        };
    }
}
function blur(a: Float32Array, w: number, h: number, r: number) {
    const R = Math.max(1, Math.round(r)),
        n = 2 * R + 1,
        t = new Float32Array(a.length),
        o = new Float32Array(a.length);
    for (let y = 0; y < h; y++) {
        let s = 0;
        const L = y * w;
        for (let x = -R; x <= R; x++) s += a[L + clamp(x, 0, w - 1)]!;
        for (let x = 0; x < w; x++) {
            t[L + x] = s / n;
            s += a[L + Math.min(w - 1, x + R + 1)]! - a[L + Math.max(0, x - R)]!;
        }
    }
    for (let x = 0; x < w; x++) {
        let s = 0;
        for (let y = -R; y <= R; y++) s += t[clamp(y, 0, h - 1) * w + x]!;
        for (let y = 0; y < h; y++) {
            o[y * w + x] = s / n;
            s += t[Math.min(h - 1, y + R + 1) * w + x]! - t[Math.max(0, y - R) * w + x]!;
        }
    }
    return o;
}

export const srgb = (hex: string): [number, number, number] => {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** Planks with growth rings, latewood lines, knots, pores and gaps. Grain runs along x. */
export function wood(
    s: Slab,
    o: {
        planks: number;
        dark: string;
        mid: string;
        light: string;
        seed: number;
        rings?: number;
        gap?: number;
        wear?: number;
    }
) {
    const r = rng(o.seed),
        [dr, dg, db] = srgb(o.dark),
        [mr, mg, mb] = srgb(o.mid),
        [lr, lg, lb] = srgb(o.light),
        rings = o.rings ?? 9,
        gap = o.gap ?? 1;
    const ps = Array.from({ length: o.planks }, () => ({
        ox: r() * 200,
        oy: r() * 200,
        tone: 0.8 + r() * 0.36,
        warm: r() - 0.5,
        bend: 0.6 + r(),
        core: r(),
        knots: Array.from({ length: r() < 0.7 ? 1 + Math.floor(r() * 2) : 0 }, () => ({
            x: r(),
            y: 0.15 + r() * 0.7,
            r: 0.05 + r() * 0.08
        }))
    }));
    const ph = s.d / o.planks,
        asp = s.w / ph;
    return s.each((x, y, i) => {
        const pi = Math.min(o.planks - 1, Math.floor(y / ph)),
            p = ps[pi]!,
            v = y / ph - pi,
            u = (x / s.w) * asp;
        let q =
            Math.abs(v - p.core) * 1.6 + (noise(u * 0.5 * p.bend + p.ox, v * 1.2 + p.oy) - 0.5) * 0.9;
        let knot = 0;
        for (const k of p.knots) {
            const dx = (u - k.x * asp) * 0.55,
                dy = v - k.y,
                dd = Math.sqrt(dx * dx + dy * dy) / k.r;
            const g = Math.exp(-dd * dd * 0.35);
            q += g * 0.55;
            knot = Math.max(knot, Math.exp(-dd * dd * 1.9));
        }
        q += (noise(u * 3 + p.ox, v * 9 + p.oy) - 0.5) * 0.06;
        const f = q * rings - Math.floor(q * rings),
            late = f < 0.86 ? (f / 0.86) ** 2.6 : 1 - (f - 0.86) / 0.14,
            fibre = noise(u * 5 + p.ox, v * 150 + p.oy),
            pore = noise(u * 9 + p.oy, v * 260 + p.ox) > 0.8 ? 1 : 0,
            cloud = fbm(u * 0.8 + p.oy, v * 2 + p.ox);
        const t = clamp(
            0.62 - late * 0.5 + (fibre - 0.5) * 0.34 + (cloud - 0.5) * 0.5 - pore * 0.12 - knot * 0.75
        );
        const a = t < 0.5 ? t * 2 : 1,
            b = t < 0.5 ? 0 : t * 2 - 1,
            tone = p.tone,
            j = i * 3;
        s.rgb[j] = (dr + (mr - dr) * a + (lr - mr) * b) * tone * (1 + p.warm * 0.05);
        s.rgb[j + 1] = (dg + (mg - dg) * a + (lg - mg) * b) * tone;
        s.rgb[j + 2] = (db + (mb - db) * a + (lb - mb) * b) * tone * (1 - p.warm * 0.12);
        s.h[i] = -late * 0.35 - pore * 0.25 + fibre * 0.3 - knot * 0.3;
        s.rough[i] = 0.5 + late * 0.12 + (cloud - 0.5) * 0.35 + pore * 0.1;
        const e = Math.min(v, 1 - v) * ph;
        if (gap && e < 3.2 * gap) {
            const k = 1 - e / (3.2 * gap);
            s.h[i]! -= k * 2.2;
            s.scale(i, 1 - k * 0.8);
            s.rough[i] = 0.9;
        }
    });
}

/**
 * A multi-start screw thread. `starts` threads, so one turn climbs `pitch` and the ridges sit pitch/starts apart.
 * Radius is `root` in the valleys and `crest` on the ridges. Top at y=0, runs down to -length.
 */
export function thread(
    crest: number,
    root: number,
    length: number,
    pitch: number,
    starts: number,
    segs: number,
    rows: number
) {
    const pos: number[] = [],
        uv: number[] = [],
        ix: number[] = [];
    for (let r = 0; r <= rows; r++)
        for (let s = 0; s <= segs; s++) {
            const a = (s / segs) * TAU,
                y = (-r / rows) * length;
            const p = (y / pitch) * starts + (a / TAU) * starts,
                f = p - Math.floor(p);
            // Flat ridge, sloped flank, flat valley, sloped flank.
            const k = f < 0.5 ? 1 : f < 0.6 ? 1 - (f - 0.5) / 0.1 : f < 0.9 ? 0 : (f - 0.9) / 0.1;
            const R = root + (crest - root) * k;
            pos.push(Math.cos(a) * R, y, Math.sin(a) * R);
            // Grain follows the thread, or it reads as rope.
            uv.push((s / segs) * starts, p * 0.4);
        }
    const W = segs + 1;
    for (let r = 0; r < rows; r++)
        for (let s = 0; s < segs; s++) {
            const a = r * W + s,
                b = a + W;
            ix.push(a, a + 1, b, b, a + 1, b + 1);
        }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    return g;
}

const O = new Object3D();
/** Bake a transform and an optional vertex colour into a geometry, ready to merge. */
export function put(
    g: BufferGeometry,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    color?: string,
    sx = 1,
    sy = 1,
    sz = 1
) {
    O.position.set(x, y, z);
    O.rotation.set(rx, ry, rz);
    O.scale.set(sx, sy, sz);
    O.updateMatrix();
    g.applyMatrix4(O.matrix);
    if (color) paint(g, color);
    return g;
}
export function paint(g: BufferGeometry, color: string) {
    const c = new Color(color),
        n = g.getAttribute("position").count,
        a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new BufferAttribute(a, 3));
    return g;
}
export function merge(gs: BufferGeometry[]) {
    const flat = gs.map(g => (g.index ? g.toNonIndexed() : g));
    const keep = new Set(
        Object.keys(flat[0]!.attributes).filter(k => flat.every(g => g.attributes[k]))
    );
    for (const g of flat)
        for (const k of Object.keys(g.attributes)) if (!keep.has(k)) g.deleteAttribute(k);
    return mergeGeometries(flat)!;
}
/** World-size UVs by dominant axis, so one plank texture fits every beam. Grain follows the longest side. */
export function boxUv(g: BufferGeometry, size: number, seed = 0) {
    g = g.index ? g.toNonIndexed() : g;
    const p = g.getAttribute("position"),
        n = g.getAttribute("normal"),
        uv = new Float32Array(p.count * 2);
    g.computeBoundingBox();
    const b = g.boundingBox!,
        d = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z],
        long = d.indexOf(Math.max(...d));
    for (let i = 0; i < p.count; i++) {
        const v = [p.getX(i), p.getY(i), p.getZ(i)],
            m = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))],
            ax = m.indexOf(Math.max(...m));
        const [a, c] = [0, 1, 2].filter(k => k !== ax) as [number, number];
        const along = a === long ? a : c === long ? c : a,
            across = along === a ? c : a;
        uv[i * 2] = v[along]! / size + seed * 0.37;
        uv[i * 2 + 1] = v[across]! / size + seed * 0.61;
    }
    g.setAttribute("uv", new BufferAttribute(uv, 2));
    return g;
}
/** Flat disc on y=0 whose UVs look straight down on a square picture. */
export function planar(g: BufferGeometry, radius: number) {
    const p = g.getAttribute("position"),
        uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
        uv[i * 2] = p.getX(i) / radius / 2 + 0.5;
        uv[i * 2 + 1] = p.getZ(i) / radius / 2 + 0.5;
    }
    g.setAttribute("uv", new BufferAttribute(uv, 2));
    return g;
}
/** Turned part from a radius/height profile. Give the points in either direction, outside stays outside. */
export function lathe(p: [number, number][], n = 64) {
    const q = p[0]![1] > p[p.length - 1]![1] ? [...p].reverse() : p;
    return new LatheGeometry(
        q.map(([x, y]) => new Vector2(x, y)),
        n
    );
}
export const cyl = (r1: number, r2: number, h: number, n = 24, open = false) =>
    new CylinderGeometry(r1, r2, h, n, 1, open);

export function picture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
    draw(c.getContext("2d")!);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
}

/** A picture of the table seen from above, for a `planar` disc: its bottom edge is the one towards the player. */
export function fromAbove(px: number, draw: (g: CanvasRenderingContext2D) => void) {
    const t = picture(px, px, draw);
    t.flipY = false;
    return t;
}

/** Reflections from a tiny throwaway set, so brass and glass mirror this room and not a stock studio. */
export function reflections(ctx: Ctx, build: (s: Scene) => void): Texture {
    const s = new Scene();
    build(s);
    const p = new PMREMGenerator(ctx.stage.renderer),
        t = p.fromScene(s, 0.02).texture;
    p.dispose();
    return t;
}

/** Google Fonts with a deadline: a slow network must not hold the table. */
const sheets = new Map<string, Promise<void>>();
export async function fonts(css: string, faces: string[]) {
    // Coming back to a place must not ask for its font again.
    let loaded = sheets.get(css);
    if (!loaded) {
        const link = Object.assign(document.createElement("link"), {
            rel: "stylesheet",
            href: `https://fonts.googleapis.com/css2?${css}&display=swap`
        });
        loaded = new Promise<void>(r => (link.onload = link.onerror = () => r()));
        sheets.set(css, loaded);
        document.head.append(link);
    }
    await Promise.race([
        loaded
            .then(() => Promise.all(faces.map(f => document.fonts.load(f, "0123456789Aß"))))
            .catch(() => {}),
        new Promise(r => setTimeout(r, 2500))
    ]);
}

export interface Frame {
    /** Degrees above the table. */ elev: number;
    /** What must fit, measured at the look point. */ halfW: number;
    halfH: number;
    y: number;
    z: number;
    fov: number;
}
/** Turns "this much must fit" into a home shot for any screen, and undoes the rig's own phone pull-back. */
export class Framer {
    private aspect = 0;
    readonly f: Frame = { elev: 40, halfW: 7, halfH: 6, y: 0, z: 0, fov: 36 };
    readonly shot: Shot = { pos: new Vector3(), look: new Vector3(), fov: 36 };
    constructor(
        private ctx: Ctx,
        private rule: (portrait: number, count: number, f: Frame) => void
    ) {}
    aim(count: number) {
        const c = this.ctx.stage.camera,
            a = (this.aspect = c.aspect),
            f = this.f;
        this.rule(smooth(1.1, 0.7, a), count, f);
        const t = Math.tan((f.fov * Math.PI) / 360),
            dist = Math.max(f.halfH / t, f.halfW / (t * a)),
            pull = Math.max(1, 1.18 / Math.max(0.42, a)) ** 0.82,
            e = (f.elev * Math.PI) / 180,
            s = this.shot;
        s.look.set(0, f.y, f.z);
        s.pos.set(0, f.y + (Math.sin(e) * dist) / pull, f.z + (Math.cos(e) * dist) / pull);
        s.fov = f.fov;
        return s;
    }
    cut(count: number) {
        const s = this.aim(count);
        this.ctx.rig.home = s;
        this.ctx.rig.snap(s);
    }
    go(count: number, ms: number) {
        void this.ctx.rig.setHome(this.aim(count), ms);
    }
    /** Call every frame: re-frames after a rotate or resize. */
    watch(count: number) {
        if (Math.abs(this.ctx.stage.camera.aspect - this.aspect) > 0.01) this.cut(count);
    }
}

const Q = new Quaternion(),
    UP = new Vector3(0, 1, 0);
/** The die lies on the thing that turns, so it has to ride along. */
export function rideAlong(ctx: Ctx, da: number) {
    const d = ctx.shared.die as Object3D | undefined;
    if (!d?.isObject3D || !da) return;
    Q.setFromAxisAngle(UP, da);
    d.position.applyQuaternion(Q);
    d.quaternion.premultiply(Q);
}
export const M4 = new Matrix4();

/** Damped 2D swing for lamps, needles and nerves. */
export class Swing {
    x = 0;
    z = 0;
    vx = 0;
    vz = 0;
    tx = 0;
    tz = 0;
    constructor(
        public k = 9,
        public c = 0.9
    ) {}
    kick(x: number, z: number) {
        this.vx += x;
        this.vz += z;
    }
    step(dt: number) {
        // Two substeps keep it stable when a robot fast-forwards.
        const n = dt > 0.03 ? 4 : 1,
            h = Math.min(dt, 0.12) / n;
        for (let i = 0; i < n; i++) {
            this.vx += ((this.tx - this.x) * this.k - this.vx * this.c) * h;
            this.vz += ((this.tz - this.z) * this.k - this.vz * this.c) * h;
            this.x += this.vx * h;
            this.z += this.vz * h;
        }
    }
    still() {
        this.x = this.tx;
        this.z = this.tz;
        this.vx = this.vz = 0;
    }
}
