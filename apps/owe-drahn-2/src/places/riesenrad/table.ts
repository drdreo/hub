/** The table: boards under old mint paint, a count ring lettered by a fairground painter, a red rim with a lamp for every number. */
import { CanvasTexture, Color, type MeshStandardMaterial, type Texture } from "three";
import { clamp, fbm, mix, noise, Slab, smooth } from "../kit.ts";
import { numerals, RING } from "../ring.ts";

export const FONT = "'Alfa Slab One', 'Rockwell Extra Bold', Rockwell, Georgia, serif";

const sheet = (px: number) => {
    const c = Object.assign(document.createElement("canvas"), { width: px, height: px }),
        g = c.getContext("2d", { willReadFrequently: true })!;
    return { c, g, C: px / 2, U: px / 10, font: (s: number) => `400 ${s}px ${FONT}` };
};
const PETROL = "#1c434a";

/** What never changes on the ring: the dark band and what is written in its gap. Clear where the boards show. */
function lettering(px: number) {
    const { g, C, U, font } = sheet(px),
        circle = (R: number, w: number, col: string) => {
            g.strokeStyle = col;
            g.lineWidth = w * U;
            g.beginPath();
            g.arc(C, C, R * U, 0, 7);
            g.stroke();
        },
        // Wider where it gets dangerous, and once round, or it cuts straight across the field.
        inner = (grow: number) => {
            for (let n = 160; n >= 0; n--) {
                const a = RING.at(-0.5 + n / 10),
                    R = RING.inner(n / 10 - 0.5) - grow;
                g.lineTo(C + Math.cos(a) * R * U, C + Math.sin(a) * R * U);
            }
            for (let k = 0; k <= 12; k++) {
                const a = RING.at(-0.5) - (k / 12) * 0.995,
                    R = mix(4.02, 3.52, k / 12) - grow;
                g.lineTo(C + Math.cos(a) * R * U, C + Math.sin(a) * R * U);
            }
            g.closePath();
        };
    for (const [grow, c] of [
        [0.13, "#efe1bd"],
        [0.07, PETROL]
    ] as const) {
        g.fillStyle = c;
        g.beginPath();
        g.arc(C, C, 4.99 * U, 0, 7);
        inner(grow);
        g.fill("evenodd");
    }
    circle(4.93, 0.035, "#efe1bd");
    // The gap at the bottom: what they shout on every ride.
    const words = "ANA GEHT NO",
        R = 4.38,
        from = RING.at(-0.5) - 0.05,
        // My own life lies at the right end.
        to = 1.35;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = font(0.36 * U);
    const wide = [...words].map(x => g.measureText(x).width + 0.035 * U),
        all = wide.reduce((a, b) => a + b, 0) / (R * U);
    let a = (from + to) / 2 + all / 2;
    [...words].forEach((x, i) => {
        const w = wide[i]! / (R * U);
        a -= w / 2;
        g.save();
        g.translate(C + Math.cos(a) * R * U, C + Math.sin(a) * R * U);
        g.rotate(a - Math.PI / 2);
        g.fillStyle = "#b3261a";
        g.fillText(x, 0.03 * U, 0.035 * U);
        g.fillStyle = "#f2dfae";
        g.fillText(x, 0, 0);
        g.restore();
        a -= w / 2;
    });
    // One quiet line round the field where the die lands.
    circle(3.2, 0.03, "#efe1bd");
    return g.getImageData(0, 0, px, px).data;
}

/** Red: the numbers. Green: their drop shade. Blue: the pennants. What colour each has depends on the count. */
export function stencils(px: number) {
    const { c, g, C, U, font } = sheet(px);
    const draw = () => {
        g.globalCompositeOperation = "source-over";
        g.fillStyle = "#000";
        g.fillRect(0, 0, px, px);
        g.globalCompositeOperation = "lighter";
        g.fillStyle = "#00f";
        for (let n = 10; n <= 15; n++) {
            const a = RING.at(n - 0.5),
                s = RING.step / 5,
                R = RING.inner(n) + 0.03;
            for (let i = 0; i < 5; i++) {
                const at = (k: number, q: number) =>
                    [C + Math.cos(a + k * s) * q * U, C + Math.sin(a + k * s) * q * U] as const;
                g.beginPath();
                g.moveTo(...at(i + 0.06, R));
                g.lineTo(...at(i + 0.94, R));
                g.lineTo(...at(i + 0.5, R + 0.17));
                g.fill();
            }
        }
        g.fillStyle = "#0f0";
        for (let i = 4; i >= 1; i--) {
            g.setTransform(1, 0, 0, 1, i * 0.013 * U, i * 0.013 * U);
            numerals(g, C, U, font, 0, 9, 0.86);
            numerals(g, C, U, font, 10, 15, 0.84);
        }
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.fillStyle = "#f00";
        numerals(g, C, U, font, 0, 9, 0.86);
        numerals(g, C, U, font, 10, 15, 0.84);
    };
    draw();
    const t = new CanvasTexture(c);
    t.flipY = false;
    t.anisotropy = 8;
    // On a slow line the letters may come after the table. Then the numbers are painted again.
    const here = () =>
        [...document.fonts].some(x => x.family.includes("Alfa Slab One") && x.status === "loaded");
    if (!here()) {
        const again = () => {
            if (!here()) return;
            done();
            draw();
            t.needsUpdate = true;
        };
        const done = () => document.fonts.removeEventListener("loadingdone", again);
        document.fonts.addEventListener("loadingdone", again);
        t.addEventListener("dispose", done);
    }
    return t;
}

/**
 * Colours the slots inside the table's own material, so they lie in the same light as the wood.
 * To come: dark with a pale number. Reached: the other way round, cream first, signal yellow from 10 up.
 * That can be read without any colour.
 */
export function count(m: MeshStandardMaterial, ink: Texture) {
    const n = { value: 0 };
    m.onBeforeCompile = s => {
        s.uniforms["count"] = n;
        s.uniforms["ink"] = { value: ink };
        const hue = (c: string) => {
            const k = new Color(c);
            return `vec3(${k.r.toFixed(4)},${k.g.toFixed(4)},${k.b.toFixed(4)})`;
        };
        s.fragmentShader = `uniform float count;uniform sampler2D ink;\n${s.fragmentShader}`.replace(
            "#include <map_fragment>",
            `#include <map_fragment>
{vec2 q=(vMapUv-.5)*10.;float r=length(q),a=mod(atan(q.y,q.x)-${(RING.from - RING.step / 2).toFixed(5)},6.2831853),u=a/${RING.step.toFixed(5)},i=floor(u);
if(i<15.5){float f=u-i,e=min(min(r-(4.02-.5*i/15.),4.84-r),min(f,1.-f)*${RING.step.toFixed(5)}*r),px=length(fwidth(q))*.6;
if(e>0.){float on=clamp(count-i+1.,0.,1.),now=on*(1.-clamp(abs(count-i),0.,1.)),bad=step(9.5,i),wave=sin(f*18.85),stripe=mix(smoothstep(-.12,.12,wave),smoothstep(.72,.86,wave),on);
vec3 k=texture2D(ink,vMapUv).rgb;
vec3 field=mix(mix(${hue("#17414a")},${hue("#f8ecd0")},on),mix(mix(${hue("#3f0a06")},${hue("#4b0d07")},stripe),mix(${hue("#ffc400")}*vec3(1.05,1.25,1.),${hue("#ffab00")},stripe),on),bad);
vec3 dark=mix(mix(${hue("#0b2126")},${hue("#e2933f")},on),mix(${hue("#160302")},${hue("#f08a00")},on),bad);
vec3 face=mix(mix(${hue("#f1e3bd")},${hue("#08242b")},on),mix(${hue("#e9d6ab")},${hue("#2c0603")},on),bad);
field=mix(field,mix(${hue("#8a6a2c")},${hue("#8e1409")},on),k.b*bad);
field=mix(field,dark,k.g);
field=mix(field,face,k.r);
field=mix(field,mix(${hue("#ffc531")},${hue("#fff6dc")},bad),now*(1.-smoothstep(.075-px,.075+px,e)));
diffuseColor.rgb=mix(diffuseColor.rgb,field*clamp(diffuseColor.g/.0561,.8,1.05),smoothstep(.018-px*.5,.018+px,e));}}}`
        );
    };
    return n;
}

export async function tableTop(px: number, breathe: () => Promise<void>) {
    const paint = lettering(px);
    await breathe();
    const s = new Slab(px, px),
        U = px / 10,
        C = px / 2,
        PLANK = 1.42;
    for (let y = 0, i = 0; y < px; y++) {
        for (let x = 0; x < px; x++, i++) {
            const dx = (x - C) / U,
                dy = (y - C) / U,
                R2 = dx * dx + dy * dy;
            if (R2 > 25.6) continue;
            const R = Math.sqrt(R2),
                // Boards under many coats of mint paint. The grain still shows through it.
                board = Math.floor(dy / PLANK + 0.5),
                seam = Math.abs(dy / PLANK + 0.5 - board - 0.5) * PLANK,
                grain =
                    noise(dx * 0.9 + board * 17, dy * 13 + 3) * 0.6 + noise(dx * 3 + 8, dy * 41) * 0.4,
                cloud = noise(dx * 0.8 + 40, dy * 0.8 + 12),
                fleck = noise(dx * 21, dy * 34),
                gap = smooth(PLANK / 2 - 0.035, PLANK / 2 - 0.008, seam),
                // Rubbed through along the joints and where many hands have been.
                bare = smooth(
                    0.7,
                    0.8,
                    grain * 0.42 + cloud * 0.42 + fleck * 0.1 + smooth(0.45, 0.72, seam) * 0.2
                ),
                tone =
                    0.93 + 0.07 * noise(board * 7.3, 2) + (cloud - 0.5) * 0.12 + (grain - 0.5) * 0.17,
                j = i * 3;
            let red = mix(0.47 * tone, 0.6 + grain * 0.14, bare),
                green = mix(0.64 * tone, 0.48 + grain * 0.14, bare),
                blue = mix(0.55 * tone, 0.33 + grain * 0.12, bare),
                h = grain * 0.5 - gap * 2 - bare * 0.4,
                rough = 0.5 + bare * 0.25 + (cloud - 0.5) * 0.25;
            const k = 1 - gap * 0.62;
            red *= k;
            green *= k;
            blue *= k;
            const a = paint[i * 4 + 3]! / 255;
            if (a > 0) {
                const dirt = 1 - 0.09 * smooth(0.45, 0.75, cloud) - 0.05 * fleck,
                    // The band only chips at its very edge, never below a number.
                    on = a * (1 - bare * 0.5 * smooth(4.86, 4.95, R));
                red = mix(red, (paint[i * 4]! / 255) * dirt, on);
                green = mix(green, (paint[i * 4 + 1]! / 255) * dirt, on);
                blue = mix(blue, (paint[i * 4 + 2]! / 255) * dirt, on);
                h = mix(h, grain * 0.2 + 0.9, on);
                rough = mix(rough, 0.55, on);
            }
            s.rgb[j] = red;
            s.rgb[j + 1] = green;
            s.rgb[j + 2] = blue;
            s.h[i] = h;
            s.rough[i] = clamp(rough);
        }
        if (y % (px >> 4) === 0) await breathe();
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
