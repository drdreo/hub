/** The table: scrubbed ash, sixty years old, cut, burnt and wet. Every pixel is made once, in small steps. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, SRGBColorSpace } from "three";
import { clamp, fbm, mix, noise, rng, smooth, srgb, TAU } from "../kit.ts";
import type { Site } from "../place.ts";
import { numerals, RING, slot } from "../ring.ts";

/** The picture covers this many units from the middle. */
export const HALF = 5.4;
/** Where the beer stands: in the gap of the ring, across from your own life. */
export const MUG = { x: -1.42, z: 4.24 };
export const FACE =
    (weight = 900) =>
    (px: number) =>
        `${weight} ${px}px 'Grenze Gotisch', Georgia, serif`;

type G = CanvasRenderingContext2D;
/** The stand-in typeface is wider than the real one. */
const big = () =>
    [...document.fonts].some(f => f.family.includes("Grenze Gotisch") && f.status === "loaded")
        ? 0.98
        : 0.86;

export function data(px: Uint8Array<ArrayBuffer>, w: number, h: number, colour: boolean) {
    const t = new DataTexture(px, w, h, RGBAFormat);
    t.magFilter = LinearFilter;
    t.minFilter = LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    if (colour) t.colorSpace = SRGBColorSpace;
    t.needsUpdate = true;
    return t;
}

function sheet(px: number, draw: (g: G, ink: (c: "r" | "g" | "b") => void) => void) {
    const c = Object.assign(document.createElement("canvas"), { width: px, height: px }),
        g = c.getContext("2d", { willReadFrequently: true })!;
    g.fillStyle = "#000";
    g.fillRect(0, 0, px, px);
    // Three masks share one canvas, one per colour channel.
    g.globalCompositeOperation = "lighter";
    g.lineCap = g.lineJoin = "round";
    draw(g, k => {
        g.fillStyle = g.strokeStyle = { r: "#f00", g: "#0f0", b: "#00f" }[k];
    });
    return g.getImageData(0, 0, px, px).data;
}

/** Everything somebody did to the table with a knife. At half size, with the numbers, it makes a soft groove. */
function cuts(g: G, px: number, groove = false) {
    const C = px / 2,
        U = px / (2 * HALF),
        r = rng(5);
    g.lineWidth = 0.045 * U;
    for (let n = 0; n <= 15; n++) {
        slot(g, n, C, U);
        g.stroke();
    }
    if (groove) numerals(g, C, U, FACE(), 0, 15, big());
    const at = (x: number, y: number, tilt: number, fn: () => void) => {
        g.save();
        g.translate(C + x * U, C + y * U);
        g.rotate(tilt);
        g.scale(U, U);
        fn();
        g.restore();
    };
    g.textAlign = "center";
    g.textBaseline = "middle";
    // The rule of the house, and the only one everybody remembers.
    at(0.1, 4.52, -0.02, () => {
        g.font = FACE(700)(0.42);
        g.fillText("ana geht no", 0, 0);
    });
    // Along the rim, where hands had nothing better to do.
    const rim = (text: string, a: number, size: number) => {
        g.font = FACE(700)(size * U);
        let w = -g.measureText(text).width / 2;
        for (const c of text) {
            const cw = g.measureText(c).width,
                b = a - (w + cw / 2) / (5.08 * U);
            g.save();
            g.translate(C + Math.cos(b) * 5.08 * U, C + Math.sin(b) * 5.08 * U);
            g.rotate(b - Math.PI / 2);
            g.fillText(c, 0, 0);
            g.restore();
            w += cw;
        }
    };
    if (!groove) {
        rim("Poldl 1961", 2.3, 0.27);
        rim("Poldl 1962", 2.68, 0.27);
    }
    at(-1.15, 2.5, 0.2, () => {
        g.font = FACE(700)(0.44);
        g.fillText("Resi + Sepp", 0, 0);
    });
    // Tallies from games nobody settled.
    g.lineWidth = 0.03 * U;
    for (const [x, y, n, tilt] of [
        [-2.95, -1.15, 9, -0.35],
        [-2.9, 1.15, 8, 0.62],
        [0.95, 2.95, 5, -0.25],
        [1.75, -2.35, 10, 0.32],
        [2.35, 1.75, 7, -0.42],
        [-0.55, -2.95, 5, 0.1]
    ] as const)
        at(x, y, tilt, () => {
            g.lineWidth = 0.05;
            for (let i = 0; i < n; i++) {
                const five = i % 5 === 4,
                    X = Math.floor(i / 5) * 0.62 + (i % 5) * 0.11;
                g.beginPath();
                g.moveTo(five ? X - 0.5 : X, five ? 0.14 : -0.18 + r() * 0.05);
                g.lineTo(five ? X : X + r() * 0.03, five ? -0.15 : 0.19);
                g.stroke();
            }
        });
}

export async function top(site: Site) {
    const px = site.low ? 1024 : 1536,
        C = px / 2,
        U = px / (2 * HALF),
        r = rng(12),
        half = px / 2;
    const deep = sheet(half, (g, ink) => {
        ink("r");
        cuts(g, half, true);
    });
    await site.breathe();
    const A = sheet(px, (g, ink) => {
        ink("r");
        cuts(g, px);
        // A dark line round the bone, so it reads where the paint is gone.
        for (let n = 10; n <= 15; n++)
            for (let i = 0, k = n - 9; i < k; i++) {
                const a = RING.at(n) + (i - (k - 1) / 2) * 0.036;
                g.beginPath();
                g.arc(C + Math.cos(a) * 5.03 * U, C + Math.sin(a) * 5.03 * U, 0.09 * U, 0, TAU);
                g.fill();
            }
        // Ox-blood from the door frame, there was some left.
        ink("g");
        for (let n = 10; n <= 15; n++) {
            slot(g, n, C, U, 0.045);
            g.fill();
        }
        ink("b");
        numerals(g, C, U, FACE(), 0, 15, big());
        // Bone pegs along the rim: that many faces of the die kill from here.
        for (let n = 10; n <= 15; n++)
            for (let i = 0, k = n - 9; i < k; i++) {
                const a = RING.at(n) + (i - (k - 1) / 2) * 0.036;
                g.beginPath();
                g.arc(C + Math.cos(a) * 5.03 * U, C + Math.sin(a) * 5.03 * U, 0.062 * U, 0, TAU);
                g.fill();
            }
    });
    await site.breathe();
    const B = sheet(px, (g, ink) => {
        const ring = (x: number, y: number, R: number, w: number, a: number, a0 = 0, a1 = TAU) => {
            g.globalAlpha = a;
            g.lineWidth = w * U;
            g.beginPath();
            g.arc(C + x * U, C + y * U, R * U, a0, a1);
            g.stroke();
        };
        // Wet: where the glass stood a minute ago. The lamp is in there.
        ink("r");
        ring(MUG.x + 0.36, MUG.z - 0.78, 0.4, 0.075, 0.95, 0.4, 5.6);
        ring(MUG.x - 0.1, MUG.z + 0.06, 0.42, 0.06, 0.7);
        ring(-2.62, 0.72, 0.4, 0.06, 0.75, 2.2, 7.2);
        ring(-2.25, 1.25, 0.4, 0.05, 0.5, 3.6, 8.4);
        ring(2.55, -1.5, 0.4, 0.06, 0.7, 0.6, 5.2);
        ring(1.2, -2.75, 0.4, 0.05, 0.6, 1, 6.4);
        g.globalAlpha = 0.8;
        for (let i = 0; i < 16; i++) {
            const a = r() * TAU,
                R = 2.5 + r() * 0.8;
            g.beginPath();
            g.arc(C + Math.cos(a) * R * U, C + Math.sin(a) * R * U, (0.02 + r() * 0.045) * U, 0, TAU);
            g.fill();
        }
        // Burnt: cigarettes on the rim, and one pan.
        ink("g");
        for (const [a, l] of [
            [3.62, 0.26],
            [3.7, 0.2],
            [5.72, 0.3],
            [0.42, 0.24]
        ] as const) {
            g.globalAlpha = 1;
            g.lineWidth = 0.12 * U;
            g.beginPath();
            g.moveTo(C + Math.cos(a) * 5.3 * U, C + Math.sin(a) * 5.3 * U);
            g.lineTo(C + Math.cos(a + 0.02) * (5.3 - l) * U, C + Math.sin(a + 0.02) * (5.3 - l) * U);
            g.stroke();
        }
        // Scratched.
        ink("b");
        for (let i = 0; i < 90; i++) {
            const x = C + (r() - 0.5) * 9.4 * U,
                y = C + (r() - 0.5) * 9.4 * U,
                a = r() * TAU,
                l = (0.15 + r() * 0.9) * U;
            g.globalAlpha = 0.2 + r() * 0.5;
            g.lineWidth = px / 1024;
            g.beginPath();
            g.moveTo(x, y);
            g.quadraticCurveTo(
                x + Math.cos(a) * l * 0.5 + r() * 9,
                y + Math.sin(a) * l * 0.5,
                x + Math.cos(a) * l,
                y + Math.sin(a) * l
            );
            g.stroke();
        }
    });
    await site.breathe();

    const map = new Uint8Array(px * px * 4),
        rough = new Uint8Array(px * px * 4),
        nor = new Uint8Array(px * px * 4),
        h = new Float32Array(px * px),
        [dr, dg, db] = srgb("#2f190b"),
        [mr, mg, mb] = srgb("#845223"),
        [lr, lg, lb] = srgb("#c08747"),
        N = 7,
        planks = Array.from({ length: N }, () => ({
            x: r() * 200,
            y: r() * 200,
            tone: 0.9 + r() * 0.2,
            bend: 0.6 + r(),
            core: r(),
            kx: (r() - 0.5) * 9,
            ky: 0.2 + r() * 0.6,
            kr: r() < 0.55 ? 0.05 + r() * 0.07 : 0
        }));
    const lerpDeep = (x: number, y: number) => {
        const X = clamp(x / 2 - 0.25, 0, half - 1.01),
            Y = clamp(y / 2 - 0.25, 0, half - 1.01),
            i = X | 0,
            j = Y | 0,
            a = X - i,
            b = Y - j,
            o = (j * half + i) * 4;
        return (
            (deep[o]! * (1 - a) * (1 - b) +
                deep[o + 4]! * a * (1 - b) +
                deep[o + half * 4]! * (1 - a) * b +
                deep[o + half * 4 + 4]! * a * b) /
            255
        );
    };
    for (let from = 0; from < px; from += 96) {
        for (let y = from; y < Math.min(px, from + 96); y++) {
            const Y = (y - C) / U,
                p = ((Y + HALF) / (2 * HALF)) * N,
                k = clamp(Math.floor(p), 0, N - 1),
                v = p - k,
                b = planks[k]!,
                gap = Math.min(v, 1 - v) * ((2 * HALF) / N);
            for (let x = 0; x < px; x++) {
                const i = y * px + x,
                    j = i * 4,
                    X = (x - C) / U,
                    R = Math.sqrt(X * X + Y * Y);
                if (R > 5.42) {
                    rough[j + 1] = 200;
                    nor[j] = nor[j + 1] = 128;
                    continue;
                }
                let q =
                        Math.abs(v - b.core) * 1.5 +
                        (noise(X * 0.32 * b.bend + b.x, v * 1.2 + b.y) - 0.5) * 0.95,
                    knot = 0;
                if (b.kr) {
                    const dx = (X - b.kx) * 0.34,
                        dy = v - b.ky,
                        dd = (dx * dx + dy * dy) / (b.kr * b.kr);
                    q += Math.exp(-dd * 0.35) * 0.55;
                    knot = Math.exp(-dd * 1.9);
                }
                q += (noise(X * 2 + b.x, v * 9 + b.y) - 0.5) * 0.06;
                const f = q * 7 - Math.floor(q * 7),
                    late = f < 0.86 ? (f / 0.86) ** 2.6 : 1 - (f - 0.86) / 0.14,
                    fibre = noise(X * 3.4 + b.x, v * 130 + b.y),
                    cloud = fbm(X * 0.7 + b.y, Y * 0.7 + b.x),
                    old = noise(X * 0.5 + 31, Y * 0.5 + 7);
                // Scrubbed pale in the middle, dark from elbows towards the rim.
                const worn = smooth(4.9, 2.2, R),
                    t = clamp(
                        0.64 +
                            worn * 0.08 -
                            late * (0.56 - worn * 0.08) +
                            (fibre - 0.5) * 0.4 +
                            (cloud - 0.5) * 0.42 -
                            knot * 0.7
                    ),
                    a = t < 0.5 ? t * 2 : 1,
                    c = t < 0.5 ? 0 : t * 2 - 1,
                    dirt = b.tone * mix(0.72, 1.1, smooth(0.25, 0.65, old));
                let cr = (dr + (mr - dr) * a + (lr - mr) * c) * dirt,
                    cg = (dg + (mg - dg) * a + (lg - mg) * c) * dirt,
                    cb = (db + (mb - db) * a + (lb - mb) * c) * dirt,
                    ro = 0.56 + late * 0.1 - (cloud - 0.5) * 0.4 + worn * 0.06,
                    hi = -late * 0.45 + fibre * 0.3 - knot * 0.3;
                const inRing = smooth(3.4, 3.62, R),
                    // The ring is stained darker than the scrubbed middle, so a slot that is on really shines.
                    shade =
                        mix(1, 0.6, smooth(4.86, 5.36, R)) *
                        mix(1, 0.5, inRing * (1 - A[j + 2]! / 255) * (1 - A[j + 1]! / 255));
                if (gap < 0.03) {
                    const g = 1 - gap / 0.03;
                    hi -= g * 2.4;
                    const s = 1 - g * 0.72;
                    cr *= s;
                    cg *= s;
                    cb *= s;
                    ro = 0.9;
                }
                const paint = A[j + 1]! / 255;
                if (paint > 0) {
                    const w = smooth(
                            0.22,
                            0.4,
                            cloud * 0.66 + noise(X * 7, Y * 7) * 0.2 + late * -0.06
                        ),
                        l = 0.62 + cr * 0.55,
                        g = paint * w * 0.94;
                    cr += (0.33 * l - cr) * g;
                    cg += (0.034 * l - cg) * g;
                    cb += (0.028 * l - cb) * g;
                    ro = mix(ro, 0.58, g);
                    hi += g * 0.25;
                }
                const d = lerpDeep(x, y),
                    cut = A[j]! / 255;
                if (d > 0.004 || cut > 0) {
                    hi -= d * 4.6;
                    // Pale wood on the lip, old dirt in the floor of the cut.
                    const lip = clamp(d * 3) * (1 - cut) * 0.3;
                    cr += (0.9 - cr) * lip;
                    cg += (0.72 - cg) * lip;
                    cb += (0.46 - cb) * lip;
                    const s = 1 - cut * 0.88;
                    cr *= s;
                    cg *= s;
                    cb *= s;
                    ro = mix(ro, 0.9, cut);
                }
                const bone = A[j + 2]! / 255;
                if (bone > 0) {
                    const g = bone * 0.95,
                        l = 0.94 + fibre * 0.08,
                        // Maple up to nine, bone for the numbers that bite.
                        low = R < 4.84 && paint === 0;
                    cr += ((low ? 0.74 : 0.97) * l - cr) * g;
                    cg += ((low ? 0.52 : 0.88) * l - cg) * g;
                    cb += ((low ? 0.27 : 0.7) * l - cb) * g;
                    ro = mix(ro, 0.4, g);
                    hi += g * 0.5;
                }
                const wet = B[j]! / 255,
                    burn = B[j + 1]! / 255,
                    cutlet = B[j + 2]! / 255;
                if (wet > 0) {
                    const s = 1 - wet * 0.34;
                    cr *= s;
                    cg *= s * (1 - wet * 0.06);
                    cb *= s * (1 - wet * 0.12);
                    ro = mix(ro, 0.09, wet);
                    hi = mix(hi, hi * 0.2 + 0.6, wet);
                }
                if (burn > 0) {
                    const s = 1 - burn * 0.9;
                    cr *= s;
                    cg *= s;
                    cb *= s;
                    hi -= burn;
                }
                if (cutlet > 0) {
                    hi -= cutlet * 1.4;
                    cr += (0.95 - cr) * cutlet * 0.2;
                    cg += (0.78 - cg) * cutlet * 0.2;
                    cb += (0.52 - cb) * cutlet * 0.2;
                }
                map[j] = clamp(cr * shade) * 255;
                map[j + 1] = clamp(cg * shade) * 255;
                map[j + 2] = clamp(cb * shade) * 255;
                map[j + 3] = 255;
                rough[j + 1] = clamp(ro) * 255;
                // Nobody else uses blue here: it tells the glow where the numbers are.
                rough[j + 2] = A[j + 2]!;
                rough[j + 3] = 255;
                h[i] = hi;
            }
        }
        await site.breathe();
    }
    const bump = px / 1000;
    for (let from = 0; from < px; from += 384) {
        for (let y = from; y < Math.min(px, from + 384); y++)
            for (let x = 0; x < px; x++) {
                const i = y * px + x,
                    j = i * 4,
                    dx = (h[x ? i - 1 : i]! - h[x < px - 1 ? i + 1 : i]!) * bump,
                    dy = (h[y ? i - px : i]! - h[y < px - 1 ? i + px : i]!) * bump,
                    l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
                nor[j] = (dx * l * 0.5 + 0.5) * 255;
                nor[j + 1] = (dy * l * 0.5 + 0.5) * 255;
                nor[j + 2] = (l * 0.5 + 0.5) * 255;
                nor[j + 3] = 255;
            }
        await site.breathe();
    }
    return {
        map: data(map, px, px, true),
        normalMap: data(nor, px, px, false),
        roughnessMap: data(rough, px, px, false)
    };
}
