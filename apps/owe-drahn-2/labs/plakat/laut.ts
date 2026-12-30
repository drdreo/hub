/**
 * Take C, "Laut". The count is a voice. 0 is a hairline whispered round the die, 15 is black type screamed past the edge of
 * the sheet. Turning it down is exactly that.
 *
 * Two values only, ink and paper, and everything that overlaps turns inside out: a shadow on paper is black, a shadow on
 * the numeral is paper. The players are the first letters of their names. The sun stands behind whoever's turn it is, so
 * their shadow lies across the number, and it sinks as the count climbs.
 */
import { CopyPass, EffectPass, SMAAEffect } from "postprocessing";
import {
    CanvasTexture,
    Color,
    DirectionalLight,
    ExtrudeGeometry,
    LinearFilter,
    Mesh,
    MeshBasicMaterial,
    Path,
    PlaneGeometry,
    Shape,
    ShapeUtils,
    Vector2,
    Vector4,
    type BufferGeometry,
    type MeshLambertMaterial
} from "three";
import { LOOKS } from "../../src/acts/base/index.ts";
import type { Act, Ctx, View } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import { TABLE } from "../../src/stage/stage.ts";
import {
    CALM,
    clamp,
    Crank,
    dress,
    fitText,
    fonts,
    frame,
    litMaterial,
    mix,
    numerals,
    ownPress,
    sector,
    shortWay,
    smooth,
    Tags,
    type HudSkin
} from "./kit.ts";

const FAMILY = "'Anybody','Arial Black',Impact,sans-serif",
    face = (weight: number, px: number) => `${Math.round(clamp(weight, 100, 900))} ${px}px ${FAMILY}`,
    INK = "#0a0a0a",
    LOUD = "#ffe500",
    DIE = 1.35,
    GROUND = (-TABLE.dieSize / 2) * (DIE - 1);
/** What the table mutters at each count. */
const SAYS = [
    "stad",
    "pst",
    "eh",
    "na ja",
    "passt",
    "no fein",
    "hoppla",
    "oha",
    "uijegerl",
    "na servas",
    "owe?",
    "jessas",
    "heast",
    "oida",
    "OIDA!",
    "OWE!"
];
const weightOf = (n: number) => 130 + 770 * clamp(n / 13) ** 0.9;

/** Trace the outline of a glyph, so it can be cut from a thick board. */
function board(ch: string, w: number, h: number, depth: number): BufferGeometry {
    const N = 72,
        c = Object.assign(document.createElement("canvas"), { width: N, height: N }),
        g = c.getContext("2d", { willReadFrequently: true })!;
    fitText(g, ch, face(900, 200), 4, 4, N - 8, N - 8);
    const px = g.getImageData(0, 0, N, N).data,
        at = (x: number, y: number) => px[(y * N + x) * 4 + 3]! / 255 - 0.5;
    // Marching squares with the ink always on the same side, so holes come out wound the other way.
    const next = new Map<string, [string, Vector2]>(),
        cut = (x0: number, y0: number, x1: number, y1: number): [string, Vector2] => {
            const flip = x1 < x0 || y1 < y0,
                [a, b, u, v] = flip ? [x1, y1, x0, y0] : [x0, y0, x1, y1],
                p = at(a, b),
                k = p / (p - at(u, v));
            return [`${a},${b},${u},${v}`, new Vector2(mix(a, u, k), mix(b, v, k))];
        };
    for (let y = 0; y < N - 1; y++)
        for (let x = 0; x < N - 1; x++) {
            const q: [number, number][] = [
                    [x, y],
                    [x + 1, y],
                    [x + 1, y + 1],
                    [x, y + 1]
                ],
                on = q.map(([a, b]) => at(a, b) > 0),
                into: [string, Vector2][] = [],
                out: [string, Vector2][] = [];
            for (let i = 0; i < 4; i++) {
                const j = (i + 1) % 4;
                if (on[i] !== on[j]) (on[j] ? into : out).push(cut(...q[i]!, ...q[j]!));
            }
            into.forEach((e, i) => next.set(e[0], out[i]!));
        }
    const loops: Vector2[][] = [];
    while (next.size) {
        const start = next.keys().next().value!,
            loop: Vector2[] = [];
        for (let k = start; next.has(k); ) {
            const [to, p] = next.get(k)!;
            next.delete(k);
            loop.push(p);
            k = to;
        }
        // Drop points that lie on the line between their neighbours.
        let pts = loop;
        for (let pass = 0; pass < 3; pass++)
            pts = pts.filter((p, i) => {
                const a = pts[(i + pts.length - 1) % pts.length]!,
                    b = pts[(i + 1) % pts.length]!;
                return (
                    i % 2 === pass % 2 ||
                    Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) >
                        0.12 * a.distanceTo(b)
                );
            });
        if (pts.length > 2)
            loops.push(pts.map(p => new Vector2((p.x / (N - 1) - 0.5) * w, (0.5 - p.y / (N - 1)) * h)));
    }
    loops.sort((a, b) => Math.abs(ShapeUtils.area(b)) - Math.abs(ShapeUtils.area(a)));
    const sign = Math.sign(ShapeUtils.area(loops[0]!)),
        shapes: Shape[] = [];
    for (const l of loops)
        if (Math.sign(ShapeUtils.area(l)) === sign) shapes.push(new Shape(l));
        else shapes[0]!.holes.push(new Path(l));
    return new ExtrudeGeometry(shapes, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}

const SHEET = /* glsl */ `
uniform float uA, uB, uK, uFat, uSun, uTell;
uniform vec2 uSize;
uniform vec4 uSayBox;
uniform vec3 uPaper;
uniform sampler2D uSay;
float invert(float a, float b){ return a + b - 2. * a * b; }`;
const PAINT = /* glsl */ `
vec2 p = vec2(W.x, -W.z);
// A 1 would hide behind the die, so it steps aside.
float d = mix(glyph(uA, (p + vec2(abs(uA - 1.) < .5 ? 1.35 : 0., 0.)) / uSize), glyph(uB, (p + vec2(abs(uB - 1.) < .5 ? 1.35 : 0., 0.)) / uSize), uK) - uFat;
float aa = fwidth(d) + 1e-5, ink = smoothstep(aa * .75, -aa * .75, d);
vec2 s = (p - uSayBox.xy) / uSayBox.zw;
if (abs(s.x) < .5 && abs(s.y) < .5) ink = invert(ink, texture2D(uSay, s + .5).a * uTell);
float shade = 1. - smoothstep(.35, .65, L / uSun);
ink = invert(ink, shade);
px = mix(uPaper, vec3(.003), ink);`;

export function laut(): Act {
    const count = new Crank(),
        U = {
            uA: { value: 0 },
            uB: { value: 0 },
            uK: { value: 0 },
            uFat: { value: 0 },
            uSun: { value: 1 },
            uTell: { value: 1 },
            uSize: { value: new Vector2(1, 1) },
            uSayBox: { value: new Vector4(0, 0, 1, 1) },
            uPaper: { value: new Color("#fff") }
        };
    let sun: DirectionalLight,
        ready = false,
        reframe = () => {},
        say: (t: string, weight: number) => void = () => {},
        said = "",
        forced: string | null = null,
        angle = Math.PI / 2,
        aspect = 1,
        /** The volume. Follows the count, but may overshoot. */ vol = 0,
        shout = 0,
        hush = 0,
        /** Somebody won: only their name is left on the sheet. */ cheer = false,
        run = 0;

    const tags = new Tags({
        w: 3.3,
        h: 1.36,
        gap: 1.75,
        edge: 7.6,
        setup: m => void (m.material.depthTest = false),
        draw(g, p, on, w, h, v) {
            const dead = v.phase !== "lobby" && p.lives <= 0;
            g.font = face(on ? 900 : 700, h * 0.5);
            const tw = Math.min(w * 0.9, g.measureText(p.name).width),
                bw = Math.max(tw + h * 0.24, h * 1.62),
                x0 = (w - bw) / 2;
            g.fillStyle = INK;
            g.fillRect(x0, 0, bw, h);
            g.fillStyle = on ? INK : "#fff";
            g.fillRect(x0 + h * 0.03, h * 0.03, bw - h * 0.06, h * 0.94);
            g.fillStyle = on ? LOUD : INK;
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.fillText(p.name, w / 2, h * (dead ? 0.52 : 0.35), w * 0.9);
            if (dead) {
                g.fillRect(x0, h * 0.47, bw, h * 0.07);
                return;
            }
            // Six strokes, and the burnt ones shrink to a dash.
            for (let i = 0; i < 6; i++) {
                const x = w / 2 + (i - 2.5) * h * 0.22;
                if (i < p.lives) g.fillRect(x - h * 0.07, h * 0.63, h * 0.14, h * 0.25);
                else g.fillRect(x - h * 0.07, h * 0.83, h * 0.14, h * 0.05);
            }
        }
    });

    const settle = (v: View, ctx: Ctx) => {
        run++;
        count.set(v.total);
        vol = v.total;
        shout = 0;
        U.uA.value = U.uB.value = v.total;
        U.uK.value = U.uFat.value = 0;
        cheer = v.phase === "over" && !!v.winner;
        forced = cheer ? `${v.players.find(p => p.id === v.winner)?.name}!` : null;
        if (cheer) U.uFat.value = -9;
        const who = v.turn ?? v.winner;
        angle = who ? sector(ctx, who) : Math.PI * 0.75;
    };

    return {
        name: "laut",
        async init(ctx) {
            const { stage } = ctx,
                { scene } = stage,
                high = stage.quality === "high";
            await fonts(face(100, 100), face(500, 100), face(900, 100));
            const atlas = numerals(
                n => face(weightOf(n), 200),
                n => (n === 1 ? [1, 1.8] : [1.8, 1.8]),
                1,
                high ? 256 : 192
            );
            const c = Object.assign(document.createElement("canvas"), { width: 1024, height: 256 }),
                g = c.getContext("2d")!,
                map = new CanvasTexture(c);
            map.minFilter = LinearFilter;
            map.generateMipmaps = false;
            say = (t, weight) => {
                g.clearRect(0, 0, 1024, 256);
                map.needsUpdate = true;
                if (cheer) return fitText(g, t, face(900, 200), 4, 4, 1016, 248);
                g.font = face(weight, 200);
                const w = Math.min(1000, g.measureText(t).width);
                g.textAlign = "center";
                g.textBaseline = "middle";
                g.fillText(t, 512, 132, w);
            };
            sun = new DirectionalLight("#fff", Math.PI);
            sun.castShadow = true;
            sun.shadow.mapSize.setScalar(high ? 2048 : 1024);
            sun.shadow.bias = -0.0006;
            Object.assign(sun.shadow.camera, {
                left: -11,
                right: 11,
                top: 13,
                bottom: -13,
                near: 1,
                far: 70
            });
            const sheet = new Mesh(
                new PlaneGeometry(170, 170).rotateX(-Math.PI / 2),
                litMaterial(
                    PAINT,
                    { ...U, uGlyphs: { value: atlas.tex }, uSay: { value: map } },
                    {},
                    atlas.glsl + SHEET
                )
            );
            sheet.position.y = GROUND;
            sheet.receiveShadow = true;
            scene.add(sun, sheet);
            scene.background = new Color("#fff");
            ownPress(stage, high ? new EffectPass(stage.camera, new SMAAEffect()) : new CopyPass());
            reframe = frame(ctx, 7.6, [68, 56], 17, [1.1, 0.7]);
            ready = true;
        },
        sync: settle,
        on: {
            started(_e, ctx) {
                settle(ctx.view(), ctx);
            },
            rolled() {
                forced = null;
            },
            async settled(e, ctx) {
                const mine = ++run;
                if (!e.counted) {
                    forced = "gratis";
                    void ctx.clock.wait(1000).then(() => mine === run && (forced = null));
                    await ctx.clock.wait(300);
                    return;
                }
                U.uA.value = e.before;
                U.uB.value = e.total;
                count.set(e.total);
                if (!CALM) void ctx.clock.tween(420, k => mine === run && (shout = 1 - k), ease.out);
                await ctx.clock.tween(
                    240 + 26 * (e.total - e.before),
                    k => {
                        if (mine !== run) return;
                        vol = mix(e.before, e.total, CALM ? clamp(k) : k);
                        U.uK.value = clamp(k * 1.6);
                    },
                    ease.back
                );
                if (mine !== run) return;
                U.uA.value = e.total;
                U.uK.value = 0;
            },
            async died(_e, ctx) {
                const mine = ++run;
                forced = "";
                // It gets so loud that there is nothing but ink. Then you can hear a pin drop.
                await ctx.clock.tween(420, k => mine === run && (U.uFat.value = k * 2.4), ease.in);
                if (mine !== run) return;
                forced = "hin";
                await ctx.clock.wait(950);
                if (mine !== run) return;
                count.set(0);
                U.uA.value = U.uB.value = 0;
                U.uK.value = 0;
                vol = 15;
                forced = null;
                await ctx.clock.tween(
                    1000,
                    k => {
                        if (mine !== run) return;
                        U.uFat.value = 0.85 * (1 - k) ** 1.5;
                        vol = 15 * (1 - k);
                    },
                    ease.inOut
                );
            },
            async owed(e, ctx) {
                const mine = ++run;
                await ctx.clock.tween(
                    1900,
                    k => {
                        if (mine !== run) return;
                        const c = e.from * (1 - k),
                            n = Math.floor(c);
                        count.c = vol = c;
                        U.uA.value = n;
                        U.uB.value = Math.min(e.from, n + 1);
                        U.uK.value = smooth(0.15, 0.85, c - n);
                    },
                    k => 1 - (1 - k) ** 2.2
                );
            },
            async turn(e, ctx) {
                const from = angle,
                    by = shortWay(sector(ctx, e.id) - from);
                await ctx.clock.tween(480, k => (angle = from + by * k), ease.inOut);
            },
            async over(_e, ctx) {
                settle(ctx.view(), ctx);
                await ctx.clock.wait(500);
            },
            reset(_e, ctx) {
                settle(ctx.view(), ctx);
            }
        },
        update(dt, _t, ctx) {
            // Frames already run while the fonts load.
            if (!ready) return;
            reframe();
            tags.update(ctx);
            aspect = ctx.stage.camera.aspect;
            const tall = aspect < 1,
                k = clamp(vol / 15, 0, 1.45),
                n = Math.round(count.c),
                full = tall ? [15.4, 19.5] : [18.5, 12.4],
                two = Math.max(U.uA.value, U.uB.value) > 9 ? 1 : 0.86;
            // The cell is two units across and the figure fills nine tenths of it.
            U.uSize.value.set(
                mix(2.9, full[0]!, k ** 0.75) * two * 0.55,
                mix(3.6, full[1]!, k ** 0.75) * 0.55
            );
            U.uPaper.value.set("#ffffff").lerp(tmp.set(LOUD), cheer ? 1 : smooth(2, 10, vol));
            const text = forced ?? SAYS[n] ?? "",
                loud = clamp(vol / 15);
            const weight = forced === "hin" ? 200 : 200 + 100 * Math.round(7 * loud),
                key = text + weight + cheer;
            if (key !== said) {
                said = key;
                say(text, weight);
            }
            const sh = forced === "hin" ? 3 : mix(1.5, 3, loud);
            if (cheer) U.uSayBox.value.set(0, -3.2, tall ? 14.2 : 15.5, 3.6);
            else if (forced === "hin") U.uSayBox.value.set(0, 2.5, sh * 4, sh);
            else U.uSayBox.value.set(tall ? 0 : -7, tall ? 11.4 : 7.4, sh * 4, sh);

            // Dead silence has no shadows either.
            hush = clamp(hush + (forced === "hin" ? dt : -dt) * 5);
            const el = mix(mix(1.0, 0.27, smooth(0, 14, vol)), 1.56, hush);
            U.uSun.value = Math.sin(el);
            sun.position
                .set(Math.cos(angle) * Math.cos(el), Math.sin(el), Math.sin(angle) * Math.cos(el))
                .multiplyScalar(34);

            dress(
                ctx,
                (m, look) => {
                    const p = ctx.view().players.find(x => x.look === look),
                        side = new MeshBasicMaterial({ color: INK });
                    m.material = [new MeshBasicMaterial({ color: LOOKS[look] ?? "#fff" }), side];
                    m.geometry = board((p?.name ?? "?")[0]!.toUpperCase(), 1.75, 2, 0.6)
                        .rotateX(-0.5)
                        .translate(0, 0.72 + GROUND, 0);
                    m.castShadow = true;
                },
                m => {
                    m.material = m.material.map((x, i) =>
                        litMaterial(
                            // The free 3 is the loud one: a yellow face.
                            `float k = smoothstep(.3, .6, diffuseColor.r); vec2 e = abs(vMapUv - .5); px = mix(vec3(.003), ${
                                i === 4 ? "vec3(1., .78, 0.)" : "vec3(1.)"
                            }, k * step(max(e.x, e.y), .455));`,
                            {},
                            { map: (x as MeshLambertMaterial).map }
                        )
                    );
                    m.scale.setScalar(DIE);
                }
            );
            const v = ctx.view(),
                crowd = v.players.length,
                up = v.players.find(p => p.id === (v.turn ?? v.winner))?.look;
            ctx.stage.scene.traverse(o => {
                if (typeof o.userData["look"] !== "number") return;
                o.scale.setScalar(1 + shout * 0.16);
                // At a full table only the one whose turn it is throws a shadow, or nobody could read the number.
                o.castShadow = crowd < 5 || o.userData["look"] === up;
            });
        }
    };
}
const tmp = new Color();

export const lautHud: HudSkin = {
    css: `.hd{font:900 21px 'Anybody','Arial Black',sans-serif;color:#0a0a0a}
.hd button{background:#0a0a0a;color:#fff;box-shadow:0 0 0 2px #fff}
.hd button.owe{background:#ffe500;color:#0a0a0a;box-shadow:0 0 0 4px #0a0a0a}
.hd button:disabled{background:#fff;color:#0a0a0a;box-shadow:inset 0 0 0 2px #0a0a0a}
.hd small{font-size:12.5px;font-weight:700}.hd .say{background:#ffe500;padding:14px;box-shadow:0 0 0 4px #0a0a0a}`
};
