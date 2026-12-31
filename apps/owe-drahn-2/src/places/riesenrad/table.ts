/** The table: old green linoleum, a count ring lettered by a fairground painter, a red rim with a lamp for every number. */
import { clamp, fbm, mix, noise, rng, Slab, smooth } from "../kit.ts";
import { numerals, RING, slot } from "../ring.ts";

export const FONT = "'Alfa Slab One', 'Rockwell Extra Bold', Rockwell, Georgia, serif";

/** What the painter put on: transparent where the linoleum shows. */
function lettering(px: number) {
    const c = Object.assign(document.createElement("canvas"), { width: px, height: px }),
        g = c.getContext("2d", { willReadFrequently: true })!,
        C = px / 2,
        U = px / 10,
        font = (s: number) => `400 ${s}px ${FONT}`,
        circle = (R: number, w: number, col: string) => {
            g.strokeStyle = col;
            g.lineWidth = w * U;
            g.beginPath();
            g.arc(C, C, R * U, 0, 7);
            g.stroke();
        };
    // A cream band, wider where it gets dangerous.
    g.fillStyle = "#efe1bd";
    g.beginPath();
    g.arc(C, C, 4.99 * U, 0, 7);
    for (let n = 160; n >= 0; n--) {
        const a = RING.at(-0.5 + n / 10),
            R = RING.inner(n / 10 - 0.5) - 0.1;
        g.lineTo(C + Math.cos(a) * R * U, C + Math.sin(a) * R * U);
    }
    // Round the gap at the bottom, or the band cuts straight across the field.
    for (let k = 0; k <= 12; k++) {
        const a = RING.at(-0.5) - (k / 12) * 1.33;
        g.lineTo(
            C + Math.cos(a) * mix(3.92, 3.42, k / 12) * U,
            C + Math.sin(a) * mix(3.92, 3.42, k / 12) * U
        );
    }
    g.closePath();
    g.fill("evenodd");
    for (let n = 0; n <= 15; n++) {
        slot(g, n, C, U, 0.035);
        const bad = n > 9;
        g.fillStyle = bad ? "#b3261a" : n % 2 ? "#e9cf8e" : "#f3e7c9";
        g.fill();
        if (!bad) continue;
        // Awning stripes and a row of pennants: danger, also for those who do not see red.
        g.save();
        g.clip();
        const a = RING.at(n - 0.5),
            s = RING.step / 6;
        g.fillStyle = "#8e170f";
        for (let i = 0; i < 6; i += 2) {
            g.beginPath();
            g.moveTo(C, C);
            g.arc(C, C, 5 * U, a + i * s, a + (i + 1) * s);
            g.fill();
        }
        g.fillStyle = "#f6c945";
        const R = RING.inner(n) + 0.03;
        for (let i = 0; i < 6; i++) {
            const at = (k: number, q: number) =>
                [C + Math.cos(a + k * s) * q * U, C + Math.sin(a + k * s) * q * U] as const;
            g.beginPath();
            g.moveTo(...at(i, R));
            g.lineTo(...at(i + 1, R));
            g.lineTo(...at(i + 0.5, R + 0.17));
            g.fill();
        }
        g.restore();
    }
    // Drop shade first, then the letter, then a thin light down the left side.
    const print = (from: number, to: number, shade: string, face: string, size: number) => {
        g.save();
        for (let i = 5; i >= 1; i--) {
            g.setTransform(1, 0, 0, 1, i * 0.013 * U, i * 0.013 * U);
            g.fillStyle = shade;
            numerals(g, C, U, font, from, to, size);
        }
        g.restore();
        g.fillStyle = face;
        numerals(g, C, U, font, from, to, size);
    };
    print(0, 9, "#d2512f", "#173a4a", 0.86);
    print(10, 15, "#2a0a06", "#fff3d3", 0.84);
    circle(4.93, 0.05, "#173a4a");
    // The gap at the bottom: what they shout on every ride.
    g.fillStyle = "#b3261a";
    const words = "ANE GEHT NO",
        R = 4.38,
        from = RING.at(-0.5) - 0.05,
        // My own life lies at the right end.
        to = 1.31;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = font(0.37 * U);
    const wide = [...words].map(x => g.measureText(x).width + 0.035 * U),
        all = wide.reduce((a, b) => a + b, 0) / (R * U);
    let a = (from + to) / 2 + all / 2;
    [...words].forEach((x, i) => {
        const w = wide[i]! / (R * U);
        a -= w / 2;
        g.save();
        g.translate(C + Math.cos(a) * R * U, C + Math.sin(a) * R * U);
        g.rotate(a - Math.PI / 2);
        g.fillStyle = "#e9b93a";
        g.fillText(x, 0.025 * U, 0.03 * U);
        g.fillStyle = "#a3200f";
        g.fillText(x, 0, 0);
        g.restore();
        a -= w / 2;
    });
    // One quiet line round the field where the die lands.
    circle(3.3, 0.035, "#efe1bd");
    return g.getImageData(0, 0, px, px).data;
}

export async function tableTop(px: number, breathe: () => Promise<void>) {
    const paint = lettering(px);
    await breathe();
    const s = new Slab(px, px),
        U = px / 10,
        C = px / 2,
        r = rng(8),
        // Where glasses stood.
        rings = Array.from({ length: 7 }, () => {
            const a = r() * 6.28,
                R = 1.4 + r() * 1.7;
            return {
                x: Math.cos(a) * R,
                y: Math.sin(a) * R,
                r: 0.3 + r() * 0.12,
                k: 0.05 + r() * 0.08
            };
        });
    for (let y = 0, i = 0; y < px; y++) {
        for (let x = 0; x < px; x++, i++) {
            const dx = (x - C) / U,
                dy = (y - C) / U,
                R2 = dx * dx + dy * dy;
            if (R2 > 25.6) continue;
            const R = Math.sqrt(R2),
                // Linoleum: long soft marbling, all in one direction.
                m =
                    noise(dx * 1.1 + dy * 0.35 + 20, dy * 5 + 3) * 0.6 +
                    noise(dx * 3 + 8, dy * 15) * 0.4,
                cloud = noise(dx * 0.8 + 40, dy * 0.8 + 12),
                fleck = noise(dx * 21, dy * 34),
                wear = smooth(3.4, 0.6, R) * 0.1 + (cloud - 0.5) * 0.12,
                k = m * 0.75 + (fleck > 0.8 ? 0.3 : 0),
                j = i * 3;
            let red = mix(0.36, 0.52, k) + wear,
                green = mix(0.53, 0.66, k) + wear * 0.8,
                blue = mix(0.47, 0.57, k) + wear * 0.7,
                h = fleck * 0.12,
                rough = 0.52 + (cloud - 0.5) * 0.3 + (fleck - 0.5) * 0.12;
            const a = paint[i * 4 + 3]! / 255;
            if (a > 0) {
                // Paint rubs off where sleeves go: at the edge first.
                const rub = fbm(dx * 2.3 + 5, dy * 2.3 + 70) + (fleck - 0.5) * 0.14,
                    on = a * (1 - smooth(0.7, 0.8, rub + smooth(4.55, 4.95, R) * 0.06) * 0.45),
                    dirt = 1 - 0.14 * smooth(0.45, 0.75, cloud) - 0.05 * fleck;
                red = mix(red, (paint[i * 4]! / 255) * dirt, on);
                green = mix(green, (paint[i * 4 + 1]! / 255) * dirt, on);
                blue = mix(blue, (paint[i * 4 + 2]! / 255) * dirt, on);
                h += on * 0.9;
                rough = mix(rough, 0.42, on);
            }
            s.rgb[j] = red;
            s.rgb[j + 1] = green;
            s.rgb[j + 2] = blue;
            s.h[i] = h;
            s.rough[i] = clamp(rough);
        }
        if (y % (px >> 4) === 0) await breathe();
    }
    for (const g of rings) {
        const w = Math.ceil((g.r + 0.1) * U),
            cx = Math.round(C + g.x * U),
            cy = Math.round(C + g.y * U);
        for (let y = -w; y <= w; y++)
            for (let x = -w; x <= w; x++) {
                const d = Math.abs(Math.hypot(x, y) / U - g.r),
                    gap = noise(Math.atan2(y, x) * 2 + g.x * 9, g.y);
                if (d > 0.04 || gap < 0.35) continue;
                const i = (cy + y) * px + cx + x;
                s.scale(i, 1 - g.k * (1 - d / 0.04) * 1.6);
                s.rough[i]! += 0.12;
            }
    }
    await breathe();
    return s.bake(1.1);
}

/** Painted boards: light grey with brush marks and chips down to the wood. Colour comes from the part itself. */
export function paintwork(px: number) {
    const s = new Slab(px, px);
    s.each((x, y, i) => {
        const u = (x / px) * 8,
            v = (y / px) * 8,
            w = (f: number) => {
                // Wraps round: two offsets blended.
                const k = x / px,
                    q = y / px,
                    n = (a: number, b: number) => noise(a * f * 0.5, b * f * 6);
                return mix(mix(n(u, v), n(u - 8, v), k), mix(n(u, v - 8), n(u - 8, v - 8), k), q);
            },
            brush = w(1) * 0.6 + w(2.7) * 0.4,
            chip = smooth(
                0.765,
                0.8,
                mix(fbm(u * 1.7 + 3, v * 3), fbm((u - 8) * 1.7 + 3, v * 3), x / px)
            ),
            j = i * 3,
            l = 0.93 + (brush - 0.5) * 0.17;
        s.rgb[j] = mix(l, 0.5, chip);
        s.rgb[j + 1] = mix(l, 0.42, chip);
        s.rgb[j + 2] = mix(l, 0.33, chip);
        s.h[i] = brush * 0.7 - chip * 1.3;
        s.rough[i] = 0.45;
    });
    return s.bake(1.4, true);
}
