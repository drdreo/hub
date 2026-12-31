/** Everything flat in the club: the record, the deck, bricks, concrete, posters. Roughness travels in the alpha channel. */
import {
    DataTexture,
    LinearFilter,
    LinearMipmapLinearFilter,
    RepeatWrapping,
    RGBAFormat,
    SRGBColorSpace,
    type MeshStandardMaterial,
    type Texture
} from "three";
import { fbm, noise, picture, rng, Slab, TAU } from "../kit.ts";
import { numerals, RING, slot } from "../ring.ts";

type G = CanvasRenderingContext2D;
export const FACE = "'Saira Stencil One', 'Arial Black', 'Arial Narrow', sans-serif";
const HAND = "'Marker Felt', 'Bradley Hand', 'Comic Sans MS', cursive";
export const CREAM = "#f1e6c9",
    SOUR = "#a9b43a",
    INK = "#14110f";

const canvas = (w: number, h = w) => {
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
    return c.getContext("2d", { willReadFrequently: true })!;
};
/** One texture instead of two: colour from the first picture, roughness from the red of the second. */
function pack(colour: G, rough: G) {
    const { width: w, height: h } = colour.canvas,
        a = colour.getImageData(0, 0, w, h).data,
        b = rough.getImageData(0, 0, w, h).data,
        out = new Uint8Array(a.length);
    out.set(a);
    for (let i = 3; i < out.length; i += 4) out[i] = b[i - 3]!;
    return data(out, w, h);
}
function data(px: Uint8Array<ArrayBuffer>, w: number, h: number, wrap = false) {
    const t = new DataTexture(px, w, h, RGBAFormat);
    t.magFilter = LinearFilter;
    t.minFilter = LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.colorSpace = SRGBColorSpace;
    if (wrap) t.wrapS = t.wrapT = RepeatWrapping;
    t.needsUpdate = true;
    return t;
}
/** Remembers how a picture was made, to make it again once the right letters are there. */
export function again<T extends Texture>(t: T, make: () => Promise<Texture>) {
    t.userData["again"] = make;
    return t;
}
/** Reads the packed roughness. Give the result to `onBeforeCompile` first. */
export const ROUGH = (s: string) =>
    s.replace(
        "#include <roughnessmap_fragment>",
        "float roughnessFactor=roughness*texture2D(map,vMapUv).a;"
    );
export type Shader = Parameters<MeshStandardMaterial["onBeforeCompile"]>[0];

/** Text along a circle. `a` is its middle, `out` = readable from outside the circle. */
function arc(g: G, text: string, C: number, R: number, a: number, out = false, gap = 0) {
    const w = [...text].map(c => g.measureText(c).width + gap),
        all = w.reduce((x, y) => x + y, 0),
        s = out ? 1 : -1;
    let at = a - (s * all) / R / 2;
    g.textAlign = "center";
    g.textBaseline = "middle";
    [...text].forEach((c, i) => {
        at += (s * w[i]!) / R / 2;
        g.save();
        g.translate(C + Math.cos(at) * R, C + Math.sin(at) * R);
        g.rotate(at + (s * Math.PI) / 2);
        g.fillText(c, 0, 0);
        g.restore();
        at += (s * w[i]!) / R / 2;
    });
}
/** Grain, dirt and dust from a small tile, so a big picture is still quick to paint. */
function dirt(g: G, alpha: number, scale: number, seed: number, mode: GlobalCompositeOperation) {
    const t = canvas(256),
        im = t.createImageData(256, 256);
    for (let y = 0, i = 0; y < 256; y++)
        for (let x = 0; x < 256; x++, i += 4) {
            const v = fbm(x / 21 + seed, y / 21 + seed) * 0.7 + noise(x / 2.2, y / 2.2 + seed) * 0.3;
            im.data[i] = im.data[i + 1] = im.data[i + 2] = v * 255;
            im.data[i + 3] = 255;
        }
    t.putImageData(im, 0, 0);
    g.save();
    g.globalAlpha = alpha;
    g.globalCompositeOperation = mode;
    g.imageSmoothingEnabled = true;
    const n = 256 * scale;
    // Mirrored tiles have no seams.
    for (let y = 0; y * n < g.canvas.height; y++)
        for (let x = 0; x * n < g.canvas.width; x++) {
            g.save();
            g.translate((x + (x % 2)) * n, (y + (y % 2)) * n);
            g.scale(x % 2 ? -scale : scale, y % 2 ? -scale : scale);
            g.drawImage(t.canvas, 0, 0);
            g.restore();
        }
    g.restore();
}

/** Radius of the paper label. Dice land on it. */
export const LABEL = 3.36;
/** The record: black grooves with the count printed on them, and a paper label as large as a dance floor. */
export async function record(px: number, breathe: () => Promise<void>) {
    const g = canvas(px),
        q = canvas(px),
        C = px / 2,
        U = px / 10,
        r = rng(4);
    const ring = (c: G, R: number, w: number, style: string, a = 0, b = TAU) => {
        c.strokeStyle = style;
        c.lineWidth = w * U;
        c.beginPath();
        c.arc(C, C, R * U, a, b);
        c.stroke();
    };
    g.fillStyle = "#100f0f";
    g.fillRect(0, 0, px, px);
    q.fillStyle = "#565656";
    q.fillRect(0, 0, px, px);
    for (let R = LABEL; R < 5; R += 0.021) {
        const v = 12 + r() * 16;
        ring(g, R, 0.012, `rgb(${v},${v},${v})`);
    }
    // Slots: thin print while they are off. From ten on the edge carries warning tape.
    for (let n = 0; n <= 15; n++) {
        const bad = n > 9;
        slot(g, n, C, U, 0.035);
        g.fillStyle = bad ? "#33100c" : "#1b1a19";
        g.fill();
        if (bad) {
            g.save();
            g.clip();
            g.beginPath();
            const a = RING.at(n - 0.5),
                b = RING.at(n + 0.5);
            g.arc(C, C, 4.69 * U, a, b);
            g.arc(C, C, 4.82 * U, b, a, true);
            g.clip();
            g.strokeStyle = "#e2432b";
            g.lineWidth = 0.1 * U;
            for (let i = -1; i < 9; i++) {
                const w = a + (i / 8) * (b - a);
                g.beginPath();
                g.moveTo(C + Math.cos(w) * 4.56 * U, C + Math.sin(w) * 4.56 * U);
                g.lineTo(C + Math.cos(w + 0.05) * 4.9 * U, C + Math.sin(w + 0.05) * 4.9 * U);
                g.stroke();
            }
            g.restore();
        }
        slot(g, n, C, U, 0.035);
        g.strokeStyle = bad ? "#a8301f" : "#5d584d";
        g.lineWidth = 0.022 * U;
        g.stroke();
    }
    const font = (k: number) => `${k}px ${FACE}`;
    g.fillStyle = CREAM;
    numerals(g, C, U, font, 0, 9, 0.8);
    g.fillStyle = "#ff8a68";
    numerals(g, C, U, font, 10, 15, 0.7);
    // Where the needle runs out: the way back.
    g.fillStyle = "#cfc6ae";
    g.font = `${0.4 * U}px ${FACE}`;
    arc(g, "OWE DRAHN", C, 4.18 * U, Math.PI / 2 + 0.17, false, 0.03 * U);
    ring(g, 4.55, 0.05, "#cfc6ae", Math.PI / 2 - 0.12, Math.PI / 2 + 0.42);
    g.beginPath();
    const tip = Math.PI / 2 + 0.5;
    for (const [a, R] of [
        [tip, 4.55],
        [tip - 0.075, 4.69],
        [tip - 0.075, 4.41]
    ] as const)
        g.lineTo(C + Math.cos(a) * R * U, C + Math.sin(a) * R * U);
    g.fill();

    await breathe();
    // The label.
    const disc = (c: G, R: number, style: string) => {
        c.fillStyle = style;
        c.beginPath();
        c.arc(C, C, R * U, 0, TAU);
        c.fill();
    };
    disc(g, LABEL + 0.05, "#050505");
    disc(g, LABEL, SOUR);
    disc(q, LABEL, "#d6d6d6");
    g.save();
    g.beginPath();
    g.arc(C, C, LABEL * U, 0, TAU);
    g.clip();
    dirt(g, 0.34, px / 1024, 3, "soft-light");
    // A second colour printed a little off, as cheap labels are.
    g.fillStyle = INK;
    g.beginPath();
    g.arc(C, C, (LABEL + 0.1) * U, Math.PI * 1.13, Math.PI * 1.87);
    g.closePath();
    g.fill();
    g.fillStyle = SOUR;
    g.font = `${0.62 * U}px ${FACE}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("KRACH & CO", C, C - 2.02 * U);
    g.font = `${0.2 * U}px ${FACE}`;
    g.fillText("SCHALLPLATTEN · BOGEN 15 · WIEN", C, C - 1.56 * U);
    g.fillStyle = INK;
    g.font = `${0.36 * U}px ${FACE}`;
    g.fillText("SEITE A", C - 2.36 * U, C - 0.02 * U);
    g.fillText("33⅓", C + 2.42 * U, C - 0.02 * U);
    g.font = `${0.25 * U}px ${FACE}`;
    g.fillText("1. ANA GEHT NO  3:33", C, C + 1.92 * U);
    g.fillText("2. OWE DRAHN  0:00", C, C + 2.26 * U);
    g.font = `${0.145 * U}px ${FACE}`;
    arc(
        g,
        "NACHBARN BITTE LÄUTEN, NICHT KLOPFEN · AB 22 UHR NUR NOCH LAUTER",
        C,
        (LABEL - 0.17) * U,
        Math.PI / 2,
        false,
        0.02 * U
    );
    // The ridge that keeps stacked records apart, a price sticker's ghost, one ring from a wet cup.
    ring(g, 1.42, 0.03, "rgba(20,17,15,.2)");
    ring(g, 1.45, 0.02, "rgba(255,255,220,.16)");
    ring(g, 0.52, 0.02, "rgba(20,17,15,.25)");
    g.strokeStyle = "rgba(60,50,10,.2)";
    g.lineWidth = 0.05 * U;
    g.beginPath();
    g.arc(C - 1.2 * U, C + 0.7 * U, 0.62 * U, 0.4, 5.3);
    g.stroke();
    g.restore();
    await breathe();
    // The spindle.
    disc(g, 0.17, "#0b0a0a");
    disc(g, 0.115, "#b9b6ae");
    disc(q, 0.17, "#404040");
    disc(g, 0.05, "#77746d");
    // Hairlines from careless hands.
    for (let i = 0; i < 26; i++) {
        const a = r() * TAU,
            R = 3.5 + r() * 1.3;
        ring(q, R, 0.02, `rgba(200,200,200,${0.2 + r() * 0.4})`, a, a + 0.1 + r() * 0.5);
    }
    return pack(g, q);
}

/** Where things sit on the deck, in table units. */
export const DECK = {
    half: 6.8,
    top: -0.86,
    button: { x: -3.35, z: 5.62 },
    lamp: { x: -4.3, z: 3.86 },
    /** The fader runs from `from` (quiet) to `to` (loud). */ fader: { x: 4.45, from: 6.1, to: 4.05 }
};
/** Thirty years of nights on brushed aluminium. */
export function deck(px: number) {
    const g = canvas(px),
        q = canvas(px),
        C = px / 2,
        U = px / (DECK.half * 2),
        r = rng(12),
        X = (x: number) => C + x * U;
    g.fillStyle = "#bdbbb5";
    g.fillRect(0, 0, px, px);
    q.fillStyle = "#7a7a7a";
    q.fillRect(0, 0, px, px);
    for (let y = 0; y < px; y += 1) {
        const v = r();
        g.fillStyle = v > 0.5 ? `rgba(255,255,250,${(v - 0.5) * 0.5})` : `rgba(20,20,24,${v * 0.34})`;
        g.fillRect(0, y, px, 1);
        const w = 70 + r() * 80;
        q.fillStyle = `rgba(${w},${w},${w},.5)`;
        q.fillRect(0, y, px, 1);
    }
    dirt(g, 0.36, px / 420, 8, "multiply");
    dirt(q, 0.5, px / 700, 8, "screen");
    const box = (x: number, z: number, w: number, d: number, R: number, style: string, tilt = 0) => {
        g.save();
        g.translate(X(x), X(z));
        g.rotate(tilt);
        g.fillStyle = style;
        g.beginPath();
        g.roundRect((-w / 2) * U, (-d / 2) * U, w * U, d * U, R * U);
        g.fill();
        g.restore();
    };
    const text = (
        t: string,
        x: number,
        z: number,
        size: number,
        style: string,
        tilt = 0,
        face = FACE
    ) => {
        g.save();
        g.translate(X(x), X(z));
        g.rotate(tilt);
        g.font = `${size * U}px ${face}`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillStyle = style;
        g.fillText(t, 0, 0);
        g.restore();
    };
    // Scratches, some down to bright metal.
    for (let i = 0; i < 90; i++) {
        const x = r() * px,
            y = r() * px,
            a = r() * TAU,
            l = (0.1 + r() ** 3 * 1.6) * U;
        for (const [c, s] of [
            [g, `rgba(${r() < 0.6 ? "235,235,228" : "25,24,24"},${0.2 + r() * 0.5})`],
            [q, "rgba(40,40,40,.8)"]
        ] as const) {
            c.strokeStyle = s;
            c.lineWidth = Math.max(0.8, px / 1100);
            c.beginPath();
            c.moveTo(x, y);
            c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
            c.stroke();
        }
    }
    // The well of the platter, and the grime that nobody ever gets out of the gap.
    for (let i = 0; i < 9; i++) {
        g.strokeStyle = "rgba(8,7,6,.17)";
        g.lineWidth = (0.12 + i * 0.09) * U;
        g.beginPath();
        g.arc(C, C, 5.42 * U, 0, TAU);
        g.stroke();
    }
    g.fillStyle = "#060606";
    g.beginPath();
    g.arc(C, C, 5.42 * U, 0, TAU);
    g.fill();
    // Rings under wet cups.
    for (const [x, z] of [
        [-2.1, 6.2],
        [2.6, 5.9],
        [-5.9, 1.5],
        [6, -1.2]
    ] as const) {
        g.strokeStyle = "rgba(50,30,8,.4)";
        g.lineWidth = 0.05 * U;
        g.beginPath();
        g.arc(X(x), X(z), 0.4 * U, r() * 6, r() * 6 + 5.2);
        g.stroke();
    }
    const { button: b, fader: f } = DECK;
    box(b.x, b.z, 1.72, 1.16, 0.12, "#0c0b0b");
    // The fader: a black plate with a scale like the count itself.
    box(f.x, (f.from + f.to) / 2, 1.28, f.from - f.to + 0.95, 0.1, "#141312");
    box(f.x, (f.from + f.to) / 2, 0.11, f.from - f.to + 0.3, 0.05, "#000");
    for (let n = 0; n <= 15; n++) {
        const z = f.from + ((f.to - f.from) * n) / 15,
            w = n % 5 ? 0.16 : 0.3;
        g.fillStyle = n > 9 ? "#e2432b" : CREAM;
        for (const s of [-1, 1]) g.fillRect(X(f.x + s * 0.34) - (w / 2) * U, X(z) - 1, w * U, 2.2);
    }
    text("LAUT", f.x, f.to - 0.33, 0.24, "#e2432b");
    text("LEISER", f.x, f.from + 0.33, 0.22, CREAM);
    // Tape, stickers, and the wisdom of people who work at night.
    const tape = (x: number, z: number, w: number, tilt: number, t: string) => {
        box(x, z, w, 0.46, 0.01, "#d9d2bd", tilt);
        text(t, x, z + 0.01, 0.31, "#1c1a4a", tilt, HAND);
    };
    tape(-1.55, -6.3, 2.5, -0.03, "Finger weg! Toni");
    box(-5.95, 5.35, 1.3, 1.3, 0.65, "#b3261b", 0);
    text("RUHE", -5.95, 5.2, 0.36, CREAM, -0.2);
    text("BITTE NICHT", -5.95, 5.58, 0.17, CREAM, -0.2);
    box(-5.85, -4.9, 1.7, 1.1, 0.06, SOUR, 0.16);
    text("TONTRÄGER", -5.82, -5.08, 0.24, INK, 0.16);
    text("KEIN BIERTRÄGER", -5.88, -4.74, 0.165, INK, 0.16);
    box(2.05, 6.32, 1.55, 0.6, 0.05, "#e9dfc6", -0.07);
    text("ZIMMERLAUTSTÄRKE", 2.05, 6.24, 0.14, INK, -0.07);
    text("war gestern", 2.06, 6.44, 0.15, "#b3261b", -0.07);
    box(5.9, 0.6, 1.5, 0.95, 0.05, "#c98a1c", 0.09);
    text("PFEIF", 5.9, 0.47, 0.32, INK, 0.09);
    text("AUF DIE NACHTRUHE", 5.9, 0.77, 0.125, INK, 0.09);
    return pack(g, q);
}

export const BRICK = 3.6;
/** Bricks in Blockverband: one course of long sides, one of heads. Soot in the joints, some repairs. */
export function bricks(px: number) {
    const s = new Slab(px, px),
        rows = 12,
        r = rng(31),
        tones = Array.from({ length: rows * 9 }, () => [r(), r(), r()] as const),
        h = px / rows;
    s.each((x, y, i) => {
        const row = Math.floor(y / h),
            head = row % 2,
            w = head ? px / 8 : px / 4,
            // Joints are never straight.
            wob = (noise(x / 23, y / 19 + 40) - 0.5) * px * 0.006,
            u = ((x + wob + (head ? w / 2 : 0) + px) % px) / w,
            c = Math.floor(u),
            fx = Math.min(u - c, 1 - u + c) * w,
            fy = Math.min(y - row * h, (row + 1) * h - y) + wob * 0.6,
            e = Math.min(fx, fy) / (px / 512),
            [a, b, d] = tones[row * 9 + c]!,
            n = noise(x / 9 + 7, y / 7) * 0.6 + noise(x / 3, y / 3) * 0.4,
            k = Math.min(1, Math.max(0, (e - 2.2 - (n - 0.5) * 2.6) / 1.7)),
            // Burnt ones are nearly black, soft ones orange.
            burnt = a > 0.84 ? 0.42 : 0.8 + b * 0.35,
            v = burnt * (0.72 + n * 0.5),
            m = 0.3 + n * 0.16,
            j = i * 3;
        s.rgb[j] = m * 0.95 + (0.56 * v - m * 0.95) * k;
        s.rgb[j + 1] = m * 0.88 + ((0.27 + d * 0.06) * v - m * 0.88) * k;
        s.rgb[j + 2] = m * 0.76 + (0.18 * v - m * 0.76) * k;
        s.h[i] = k * (1.6 + (b - 0.5) * 0.7) + n * 0.5 - (n > 0.74 ? 0.6 * k : 0);
    });
    return s;
}
/** Only colour and bumps. Bricks are equally rough everywhere. */
export function bakeBricks(s: Slab) {
    const { map, normalMap, roughnessMap } = s.bake(1.5, true);
    roughnessMap.dispose();
    return { map, normalMap };
}

export const FLOOR = 7;
/** Concrete that has seen a lot of beer. Where it is dark it is wet. */
export function concrete(px: number) {
    const out = new Uint8Array(px * px * 4),
        f = 256 / px;
    for (let y = 0, i = 0; y < px; y++)
        for (let x = 0; x < px; x++, i += 4) {
            const u = x * f,
                v = y * f,
                // Blend the far edge into the near one so that it repeats.
                k = Math.min(1, Math.max(0, (x - px * 0.8) / (px * 0.2))),
                l = Math.min(1, Math.max(0, (y - px * 0.8) / (px * 0.2))),
                n = (a: number, b: number) =>
                    fbm(a / 30, b / 30) * 0.75 + noise(a / 1.6, b / 1.6) * 0.25,
                a = n(u, v),
                q =
                    k || l
                        ? (a * (1 - k) + n(u - 256, v) * k) * (1 - l) +
                          (n(u, v - 256) * (1 - k) + n(u - 256, v - 256) * k) * l
                        : a,
                wet = Math.min(1, Math.max(0, (0.42 - q) * 5)),
                w = (0.24 + q * 0.3) * (1 - wet * 0.38) * 255;
            out[i] = w;
            out[i + 1] = w * 0.95;
            out[i + 2] = w * 0.88;
            out[i + 3] = (0.86 - wet * 0.72) * 255;
        }
    return data(out, px, px, true);
}

/** Places on the printed sheet, in 1/1024: x, y, w, h. */
export const PRINT = {
    exit: [0, 0, 256, 128],
    bogen: [256, 0, 320, 200],
    p1: [0, 210, 240, 340],
    p2: [250, 210, 240, 340],
    p3: [500, 210, 240, 340],
    p4: [750, 210, 240, 340],
    p5: [0, 560, 340, 230],
    p6: [350, 560, 230, 300],
    case1: [600, 0, 400, 90],
    case2: [600, 100, 400, 90],
    p7: [810, 560, 200, 280],
    list: [0, 800, 200, 220],
    start: [220, 880, 300, 180],
    plate: [540, 900, 480, 60]
} as const;
export function prints() {
    return picture(1024, 1024, g => {
        const r = rng(77);
        const on = (k: keyof typeof PRINT, bg: string | null, fn: (w: number, h: number) => void) => {
            const [x, y, w, h] = PRINT[k];
            g.save();
            g.translate(x, y);
            g.beginPath();
            g.rect(0, 0, w, h);
            g.clip();
            if (bg) {
                g.fillStyle = bg;
                g.fillRect(0, 0, w, h);
            }
            g.textAlign = "center";
            g.textBaseline = "middle";
            fn(w, h);
            g.restore();
        };
        const t = (s: string, x: number, y: number, px: number, c: string, max?: number) => {
            g.fillStyle = c;
            g.font = `${px}px ${FACE}`;
            g.fillText(s, x, y, max);
        };
        /** Creases, staples, a corner torn off, paste that shines through. */
        const age = (w: number, h: number) => {
            for (let i = 0; i < 5; i++) {
                g.strokeStyle = `rgba(${i % 2 ? "255,255,255" : "0,0,0"},.16)`;
                g.lineWidth = 2;
                g.beginPath();
                g.moveTo(r() * w, 0);
                g.lineTo(r() * w, h);
                g.stroke();
            }
            g.fillStyle = "#2b211b";
            const c = r() < 0.5 ? 0 : w,
                s = c ? -1 : 1;
            g.beginPath();
            g.moveTo(c, h);
            g.lineTo(c + s * w * (0.2 + r() * 0.25), h);
            g.lineTo(c + s * w * 0.12, h - h * 0.08);
            g.lineTo(c, h - h * (0.12 + r() * 0.16));
            g.fill();
        };
        on("exit", "#0d7a45", (w, h) => {
            g.fillStyle = "#eafff0";
            g.fillRect(w * 0.6, h * 0.13, w * 0.2, h * 0.74);
            g.strokeStyle = g.fillStyle = "#eafff0";
            g.lineWidth = 13;
            g.lineCap = g.lineJoin = "round";
            g.beginPath();
            g.arc(w * 0.44, h * 0.2, 10, 0, 7);
            g.fill();
            g.beginPath();
            g.moveTo(w * 0.41, h * 0.38);
            g.lineTo(w * 0.35, h * 0.62);
            g.lineTo(w * 0.42, h * 0.72);
            g.lineTo(w * 0.38, h * 0.9);
            g.moveTo(w * 0.35, h * 0.62);
            g.lineTo(w * 0.27, h * 0.76);
            g.lineTo(w * 0.17, h * 0.76);
            g.stroke();
            g.lineWidth = 9;
            g.beginPath();
            g.moveTo(w * 0.41, h * 0.38);
            g.lineTo(w * 0.5, h * 0.5);
            g.lineTo(w * 0.56, h * 0.44);
            g.moveTo(w * 0.41, h * 0.38);
            g.lineTo(w * 0.31, h * 0.4);
            g.lineTo(w * 0.27, h * 0.52);
            g.stroke();
            g.beginPath();
            g.moveTo(w * 0.86, h * 0.3);
            g.lineTo(w * 0.97, h * 0.5);
            g.lineTo(w * 0.86, h * 0.7);
            g.fill();
        });
        on("bogen", "#f4efe2", (w, h) => {
            g.strokeStyle = "#1d2b52";
            g.lineWidth = 7;
            g.strokeRect(10, 10, w - 20, h - 20);
            t("STADTBAHNBOGEN", w / 2, 42, 27, "#1d2b52", w - 44);
            t("15", w / 2, 122, 128, "#1d2b52");
            g.fillStyle = "#5b2d18";
            for (const [x, y] of [
                [22, 180],
                [300, 24],
                [296, 176]
            ] as const) {
                g.beginPath();
                g.ellipse(x, y, 9 + r() * 9, 6 + r() * 8, 1, 0, 7);
                g.fill();
            }
        });
        on("p1", SOUR, (w, h) => {
            t("BASS", w / 2, 74, 94, INK, w - 20);
            t("STATT", w / 2, 146, 60, INK, w - 20);
            t("SCHLAF", w / 2, 216, 70, INK, w - 20);
            t("JEDEN FREITAG · AB 23 H", w / 2, 276, 17, INK);
            t("EINTRITT: EH", w / 2, 304, 24, "#a01f12");
            age(w, h);
        });
        on("p2", "#e7dcc3", (w, h) => {
            g.fillStyle = "#b3261b";
            g.beginPath();
            g.arc(w / 2, 142, 96, 0, 7);
            g.fill();
            g.fillStyle = "#e7dcc3";
            g.beginPath();
            g.arc(w / 2, 142, 30, 0, 7);
            g.fill();
            t("DJ GEMEINDEBAU", w / 2, 262, 40, INK, w - 20);
            t("STIEGE 3, TÜR 12", w / 2, 300, 20, INK);
            age(w, h);
        });
        on("p3", "#1b1816", (w, h) => {
            for (let i = 0; i < 9; i++) {
                g.fillStyle = "#e0922a";
                g.fillRect(24 + i * 22, 190 - i * i * 2 - 14, 14, 20 + i * i * 2);
            }
            t("LÄRMSCHUTZ", w / 2, 236, 40, "#e0922a", w - 20);
            t("LIVE", w / 2, 280, 46, "#e7dcc3");
            t("(NACHBARN FREI)", w / 2, 316, 16, "#e7dcc3");
            age(w, h);
        });
        on("p4", "#b3261b", (w, h) => {
            t("NACHT", w / 2, 70, 72, "#f1e6c9", w - 20);
            t("DER", w / 2, 124, 34, "#f1e6c9");
            t("OFFENEN", w / 2, 172, 54, "#f1e6c9", w - 20);
            t("FENSTER", w / 2, 226, 56, "#f1e6c9", w - 20);
            t("BESCHWERDEN BITTE TANZEND", w / 2, 290, 15, "#f1e6c9");
            age(w, h);
        });
        on("p5", "#d9cfb8", (w, h) => {
            t("KA GEHÖR.", w / 2, 76, 66, INK, w - 24);
            t("KA PROBLEM.", w / 2, 146, 54, "#b3261b", w - 24);
            t("OHRSTÖPSEL AN DER BAR, 1 EURO", w / 2, 200, 17, INK);
            age(w, h);
        });
        on("p6", "#c98a1c", (w, h) => {
            t("TRAM", w / 2, 60, 66, INK);
            t("& BASS", w / 2, 124, 54, INK);
            t("DIE LETZTE FAHRT", w / 2, 180, 21, INK);
            g.fillStyle = INK;
            for (let i = 0; i < 4; i++) g.fillRect(22 + i * 48, 208, 40, 42);
            age(w, h);
        });
        on("p7", "#e7dcc3", (w, h) => {
            t("GESUCHT:", w / 2, 44, 32, INK);
            t("RUHE", w / 2, 128, 74, "#b3261b", w - 16);
            t("ZULETZT GESEHEN 1897", w / 2, 210, 15, INK);
            age(w, h);
        });
        on("list", "#efe7d2", w => {
            t("GARDEROBE 2,-", w / 2, 40, 22, INK);
            t("VERLOREN: 0,-", w / 2, 84, 22, INK);
            t("GEFUNDEN: PECH", w / 2, 128, 20, "#b3261b");
        });
        on("case1", "#1b1c1e", w => t("BUMM GMBH", w / 2, 48, 66, "#d8d2c0", w - 30));
        on("case2", "#1b1c1e", w => t("NED WERFEN", w / 2, 48, 62, "#d8d2c0", w - 30));
        on("plate", "#0d0c0c", (w, h) => {
            t("KRACH & CO", 110, h / 2 + 2, 30, "#cfc6ae");
            t("DIREKTANTRIEB · AUCH NACHTS", 335, h / 2 + 2, 17, "#cfc6ae");
        });
        on("start", "#cfccc4", (w, h) => {
            g.fillStyle = "rgba(60,50,30,.16)";
            g.beginPath();
            // Thirty years of one thumb.
            g.ellipse(w * 0.56, h * 0.62, 84, 56, 0.2, 0, 7);
            g.fill();
            t("START", w / 2, h * 0.32, 48, INK);
            t("STOPP", w / 2, h * 0.7, 48, INK);
        });
    });
}
