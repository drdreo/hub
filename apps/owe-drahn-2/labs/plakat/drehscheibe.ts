/**
 * Take B, "Drehscheibe". The number is a sound and the picture is its echo.
 *
 * Every line on the table and the floor runs parallel to the outline of the numeral (it is a distance field), and wraps
 * round whoever's turn it is as well. The count turns up how many lines there are, how thick, how fast they travel and how
 * badly their colours fight. The table is a combination lock: cut into rings that spin the next number into place.
 */
import { CopyPass, EffectPass, SMAAEffect } from "postprocessing";
import {
    BackSide,
    CanvasTexture,
    CapsuleGeometry,
    Color,
    DirectionalLight,
    CylinderGeometry,
    Mesh,
    MeshBasicMaterial,
    PlaneGeometry,
    RingGeometry,
    Vector2,
    Vector3,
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
    type HudSkin,
    type Uniforms
} from "./kit.ts";

const FONT = "900 200px 'Unbounded','Arial Black',Impact,sans-serif";
/** Outer edge of each ring of the lock. The die lives inside the first two, so those stay level. */
const RINGS = [1.75, 3.1, 4.15, 5.15];
const DIE = 1.35,
    TOP_Y = (-TABLE.dieSize / 2) * (DIE - 1);

/** count, line, gap. Black on white is quiet. From 10 the two colours are equally bright, so the eye can't settle. */
const INKS: [number, string, string][] = [
    [0, "#141210", "#f6f3ea"],
    [4, "#141210", "#fff9e0"],
    [7, "#141210", "#ffd21a"],
    [9, "#1a1ad6", "#ffb01a"],
    [10, "#1238e0", "#ff7a1a"],
    [13, "#00a04c", "#ff2f7d"],
    [15, "#0077ff", "#ff2a1a"]
];

const ECHO = /* glsl */ `
uniform float uA, uB, uTime, uHeat, uDense, uWeight, uCheck, uHush;
uniform vec2 uSeat; uniform float uSeatOn; uniform vec2 uHushAt;
uniform vec3 uLine, uGap;
mat2 turn(float a){ float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
vec3 echo(vec2 w, float rot, float k, float ring, float shade){
    vec2 p = turn(rot) * vec2(w.x, -w.y);
    // Past the edge of the drawn figure the lines go on as if from a circle.
    float rad = length(p); vec2 pc = p * min(1., 6.4 / max(rad, .01));
    float g = mix(glyph(uA, pc), glyph(uB, pc), k) + max(0., rad - 6.4);
    float seat = length(w - uSeat) - 1.05 + (1. - uSeatOn) * 60.;
    float d = smin(g, seat, 1.6);
    float aa = fwidth(d) + 1e-4;
    // The lines.
    float ph = (d - .34) * uDense - uTime;
    // Each ring cuts them into tiles and flips every second one.
    float a = atan(p.y, p.x) + rot * .7 + uTime * .11 * (mod(ring, 2.) * 2. - 1.);
    float cells = 14. + ring * 4., q = sin(a * cells), flip = smoothstep(-1., 1., (q - mix(1.05, 0., uCheck)) / (fwidth(q) + 1e-4)) * step(.8, ph);
    float tri = abs(fract(ph) - .5) * 2., wd = clamp(aa * uDense * 1.4, .02, 1.);
    float line = smoothstep(1. - uWeight - wd, 1. - uWeight + wd, tri);
    line = mix(line, 1. - line, flip);
    // A shadow is the same pattern, inside out.
    line = mix(1. - line, line, shade);
    line = mix(line, .5, smoothstep(.55, 1.1, aa * uDense));
    vec3 col = mix(uGap, uLine, line);
    // The source itself: solid black in a white skin, whatever goes on around it.
    float skin = .13 + .07 * uHeat;
    col = mix(col, vec3(1.), smoothstep(aa, -aa, d - skin * 2.));
    col = mix(col, vec3(.007), smoothstep(aa, -aa, min(g, seat)));
    // Where the table is cut.
    float cut = abs(rad - uEdge);
    col = mix(col, vec3(1.), smoothstep(aa, -aa, min(g, seat)) * smoothstep(.045 + fwidth(rad), .045 - fwidth(rad), cut));
    // Dead: the plug is pulled.
    float h = length(w - uHushAt) - uHush;
    col = mix(col, vec3(.007), smoothstep(.06, -.06, h));
    return col;
}`;

export function drehscheibe(): Act {
    const count = new Crank(),
        U = {
            uA: { value: 0 },
            uB: { value: 0 },
            uTime: { value: 0 },
            uHeat: { value: 0 },
            uDense: { value: 0.5 },
            uWeight: { value: 0.1 },
            uCheck: { value: 0 },
            uHush: { value: -1 },
            uHushAt: { value: new Vector2() },
            uSeat: { value: new Vector2(0, TABLE.seatRadius) },
            uSeatOn: { value: 0 },
            uLine: { value: new Color() },
            uGap: { value: new Color() }
        } satisfies Uniforms;
    interface Ring {
        top: Mesh;
        rot: { value: number };
        k: { value: number };
        lift: number;
    }
    const rings: Ring[] = [];
    let word: {
            m: Mesh<PlaneGeometry, MeshBasicMaterial>;
            show(t: string, color: string, w: number, h: number): void;
        },
        ready = false,
        reframe = () => {},
        spinning = 0,
        run = 0,
        heat = 0,
        angle = Math.PI / 2;

    const tags = new Tags({
        w: 3.5,
        h: 1.5,
        gap: 1.95,
        edge: 7.5,
        setup: m => void (m.material.depthTest = false),
        draw(g, p, on, w, h, v) {
            const dead = v.phase !== "lobby" && p.lives <= 0,
                [ink, paper] = on ? ["#fff", "#141210"] : ["#141210", "#fff"],
                r = h * 0.1;
            g.font = FONT.replace("200px", `${h * 0.4}px`);
            const tw = Math.min(w * 0.76, g.measureText(p.name).width),
                bw = Math.max(tw, r * 14) + h * 0.42,
                pill = (inset: number, c: string) => {
                    g.fillStyle = c;
                    g.beginPath();
                    g.roundRect(
                        (w - bw) / 2 + inset,
                        inset,
                        bw - inset * 2,
                        h - inset * 2,
                        h * 0.36 - inset
                    );
                    g.fill();
                };
            pill(0, "#141210");
            pill(h * 0.035, "#fff");
            pill(h * 0.07, paper);
            g.fillStyle = ink;
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.globalAlpha = dead ? 0.45 : 1;
            g.fillText(p.name, w / 2, h * (dead ? 0.53 : 0.38), w * 0.76);
            g.globalAlpha = 1;
            if (dead) g.fillRect((w - tw) / 2 - h * 0.08, h * 0.46, tw + h * 0.16, h * 0.09);
            else
                for (let i = 0; i < 6; i++) {
                    g.beginPath();
                    g.arc(w / 2 + (i - 2.5) * r * 2.5, h * 0.75, i < p.lives ? r : r * 0.3, 0, 7);
                    g.fill();
                }
        }
    });

    const still = () => {
        for (const r of rings) r.rot.value = r.k.value = 0;
        spinning = 0;
    };
    const settle = (v: View, ctx: Ctx) => {
        run++;
        still();
        count.set(v.total);
        heat = v.total;
        U.uA.value = U.uB.value = v.total;
        U.uHush.value = -1;
        U.uSeatOn.value = v.turn ? 1 : 0;
        if (v.turn) angle = sector(ctx, v.turn);
        word.m.visible = false;
        if (v.phase === "over") crown(v, ctx);
    };
    const crown = (v: View, ctx: Ctx) => {
        if (!v.winner) return;
        angle = sector(ctx, v.winner);
        U.uSeatOn.value = 1;
        U.uHushAt.value.set(0, 0);
        U.uHush.value = RINGS.at(-1)! + 0.02;
        word.show(
            (v.players.find(p => p.id === v.winner)?.name ?? "").toUpperCase(),
            "#ffd21a",
            8.8,
            3
        );
    };
    /** Spin the rings until `to` stands. Outer rings travel further and lock later. */
    const dial = async (ctx: Ctx, to: number, steps: number) => {
        const mine = ++run;
        U.uA.value = count.c;
        U.uB.value = to;
        count.c = to;
        spinning = 1;
        const turns = 1 + Math.floor(steps / 3);
        void ctx.clock.tween(420, k => mine === run && (heat = mix(to - steps, to, k)), ease.out);
        await Promise.all(
            rings.map((r, i) =>
                ctx.clock.tween(
                    CALM ? 1 : 250 + i * 80 + steps * 18,
                    k => {
                        if (mine !== run) return;
                        r.rot.value =
                            -(1 - k) *
                            Math.PI *
                            (CALM ? 0 : i === 0 ? turns : turns + (i % 2)) *
                            (i % 2 ? 1 : -1);
                        r.k.value = smooth(0.25, 0.7, k);
                    },
                    // Past the notch, then back into it.
                    k => 1 + 2.1 * (k - 1) ** 3 + 1.1 * (k - 1) ** 2
                )
            )
        );
        if (mine !== run) return;
        U.uA.value = to;
        still();
    };

    return {
        name: "drehscheibe",
        async init(ctx) {
            const { stage } = ctx,
                { scene } = stage,
                high = stage.quality === "high";
            await fonts("900 100px 'Unbounded'");
            const atlas = numerals(
                () => FONT,
                n => (n < 10 ? [6.6, 7.9] : [8.8, 6.2]),
                7,
                high ? 224 : 160
            );
            const uni: Uniforms = { ...U, uGlyphs: { value: atlas.tex } },
                head = atlas.glsl + ECHO;

            const sun = new DirectionalLight("#fff", Math.PI);
            sun.position.set(-9, 8.5, -5);
            sun.castShadow = true;
            sun.shadow.mapSize.setScalar(high ? 2048 : 1024);
            sun.shadow.bias = -0.0008;
            sun.shadow.normalBias = 0.03;
            Object.assign(sun.shadow.camera, {
                left: -11,
                right: 11,
                top: 11,
                bottom: -11,
                near: 1,
                far: 32
            });
            scene.add(sun);
            scene.background = new Color("#141210");

            const paint = "px = echo(W.xz, uRot, uK, uRing, smoothstep(.15, .45, L));",
                own = "uniform float uRot, uK, uRing, uEdge;\n";
            const floor = new Mesh(
                new PlaneGeometry(170, 170).rotateX(-Math.PI / 2),
                litMaterial(
                    paint,
                    {
                        ...uni,
                        uRot: { value: 0 },
                        uK: { value: 0 },
                        uRing: { value: 5 },
                        uEdge: { value: RINGS.at(-1)! }
                    },
                    {},
                    own + head
                )
            );
            floor.position.y = -0.8;
            floor.receiveShadow = true;
            scene.add(floor);
            RINGS.forEach((r1, i) => {
                const rot = { value: 0 },
                    k = { value: 0 },
                    top = new Mesh(
                        new RingGeometry(i ? RINGS[i - 1]! : 0, r1, 96, 1).rotateX(-Math.PI / 2),
                        litMaterial(
                            paint,
                            { ...uni, uRot: rot, uK: k, uRing: { value: i }, uEdge: { value: r1 } },
                            {},
                            own + head
                        )
                    ),
                    wall = new Mesh(
                        new CylinderGeometry(r1, r1, 2, 96),
                        new MeshBasicMaterial({ color: "#141210" })
                    );
                wall.position.y = -1.012;
                wall.castShadow = true;
                top.add(wall);
                top.receiveShadow = true;
                scene.add(top);
                rings.push({ top, rot, k, lift: i < 2 ? 0 : (i - 1) * -0.17 });
            });

            const c = Object.assign(document.createElement("canvas"), { width: 1024, height: 400 }),
                g = c.getContext("2d")!,
                map = new CanvasTexture(c);
            map.anisotropy = 8;
            const m = new Mesh(
                new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
                new MeshBasicMaterial({ map, transparent: true, depthTest: false, alphaTest: 0.02 })
            );
            m.renderOrder = 9;
            m.visible = false;
            scene.add(m);
            word = {
                m,
                show(t, color, w, h) {
                    g.clearRect(0, 0, 1024, 400);
                    fitText(g, t, FONT, 24, 24, 976, 352);
                    g.globalCompositeOperation = "source-in";
                    g.fillStyle = "#fff";
                    g.fillRect(0, 0, 1024, 400);
                    g.globalCompositeOperation = "source-over";
                    m.material.color.set(color);
                    map.needsUpdate = true;
                    m.scale.set(w, 1, h);
                    m.position.set(0, 0.1, 0);
                    m.visible = true;
                }
            };

            ownPress(stage, high ? new EffectPass(stage.camera, new SMAAEffect()) : new CopyPass());
            reframe = frame(ctx, 7.6, [74, 62], 17.2, [1.4, 0.85]);
            ready = true;
        },
        sync: settle,
        on: {
            started(_e, ctx) {
                settle(ctx.view(), ctx);
            },
            rolled() {
                word.m.visible = false;
            },
            async settled(e, ctx) {
                if (!e.counted) {
                    // Free: the rings rattle against the notch and stay where they are.
                    await ctx.clock.tween(
                        CALM ? 1 : 380,
                        k =>
                            rings.forEach(
                                (r, i) =>
                                    (r.rot.value =
                                        Math.sin(k * Math.PI * 4) * 0.09 * (1 - k) * (i % 2 ? 1 : -1))
                            ),
                        ease.linear
                    );
                    return;
                }
                await dial(ctx, e.total, e.total - e.before);
            },
            async died(e, ctx) {
                const mine = ++run,
                    s = ctx.seat(e.id).pos;
                U.uHushAt.value.set(s.x, s.z);
                await ctx.clock.tween(420, k => (U.uHush.value = k * 34), ease.in);
                if (mine !== run) return;
                still();
                count.set(0);
                heat = 0;
                U.uA.value = U.uB.value = 0;
                U.uSeatOn.value = 0;
                word.show("HIN", "#ffffff", 8.4, 5.4);
                await ctx.clock.wait(900);
                if (mine !== run) return;
                word.m.visible = false;
                U.uHushAt.value.set(0, 0);
                await ctx.clock.tween(850, k => (U.uHush.value = mix(26, 2.2, k)), ease.out);
                if (mine === run) U.uHush.value = -1;
            },
            async owed(e, ctx) {
                const mine = ++run;
                word.m.visible = false;
                spinning = 1;
                await ctx.clock.tween(
                    2050,
                    k => {
                        if (mine !== run) return;
                        const c = e.from * (1 - clamp(k * 1.12)),
                            n = Math.floor(c);
                        count.c = c;
                        heat = c;
                        U.uA.value = n;
                        U.uB.value = Math.min(n + 1, e.from);
                        for (const [i, r] of rings.entries()) {
                            r.rot.value = CALM ? 0 : (1 - k) * Math.PI * 2 * (3 - i * 0.5);
                            r.k.value = smooth(0.2, 0.8, c - n);
                        }
                    },
                    k => 1 - (1 - k) ** 2.6
                );
                if (mine !== run) return;
                count.set(0);
                U.uA.value = U.uB.value = 0;
                still();
            },
            async turn(e, ctx) {
                const to = sector(ctx, e.id);
                if (!U.uSeatOn.value) {
                    angle = to;
                    U.uSeatOn.value = 1;
                    return;
                }
                const from = angle,
                    by = shortWay(to - from);
                await ctx.clock.tween(420, k => (angle = from + by * k), ease.inOut);
            },
            async over(_e, ctx) {
                run++;
                still();
                crown(ctx.view(), ctx);
                await ctx.clock.wait(600);
            },
            reset(_e, ctx) {
                settle(ctx.view(), ctx);
            }
        },
        update(dt, t, ctx) {
            // Frames already run while the fonts load.
            if (!ready) return;
            reframe();
            tags.update(ctx);
            // The die would only sit in the middle of the lettering.
            const die = ctx.shared["die"] as Mesh | undefined;
            if (die) die.visible = !word.m.visible;
            const h = clamp(heat / 15);
            U.uHeat.value = h;
            U.uDense.value = mix(0.62, 2.3, h ** 1.25);
            U.uWeight.value = mix(0.1, 0.5, smooth(0, 9, heat));
            U.uCheck.value = smooth(8.5, 11, heat);
            // Under two lines a second past any point, even at 15: lively, but it can't strobe.
            if (!CALM) U.uTime.value += dt * smooth(2, 15, heat) * 1.3;
            const seat = U.uSeat.value;
            seat.set(Math.cos(angle) * TABLE.seatRadius, Math.sin(angle) * TABLE.seatRadius);
            let i = 1;
            while (i < INKS.length - 1 && INKS[i]![0] < heat) i++;
            const a = INKS[i - 1]!,
                b = INKS[i]!,
                k = clamp((heat - a[0]) / (b[0] - a[0]));
            U.uLine.value.set(a[1]).lerp(tmp.set(b[1]), k);
            U.uGap.value.set(a[2]).lerp(tmp.set(b[2]), k);
            for (const [j, r] of rings.entries())
                r.top.position.y =
                    TOP_Y +
                    r.lift +
                    (j < 2 || CALM ? 0 : Math.sin(t * 2.1 + j * 2.2) * 0.13 * smooth(9, 14, heat)) +
                    spinning * r.lift * 0.5;
            dress(
                ctx,
                (m, look) => {
                    const c = new Color(LOOKS[look] ?? "#fff");
                    m.material = litMaterial(
                        `float s = sin(O.y * 15. + atan(O.z, O.x)); px = mix(uC, vec3(.007), smoothstep(-1., 1., (s - .25) / fwidth(s))); px = mix(px, vec3(.007), step(L, .02) * .0);`,
                        { uC: { value: new Vector3(c.r, c.g, c.b) } },
                        {},
                        "uniform vec3 uC;"
                    );
                    m.geometry = new CapsuleGeometry(0.58, 0.92, 8, 28).translate(0, 0.24, 0);
                    m.add(hull(m, 1.12, 1.06, "#141210"), hull(m, 1.28, 1.13, "#ffffff"));
                },
                m => {
                    m.material = m.material.map(x =>
                        litMaterial(
                            "float k = smoothstep(.3, .6, diffuseColor.r); bool free = diffuseColor.g > diffuseColor.r * 1.6 && diffuseColor.g > .25; px = mix(free ? vec3(1., .02, .12) : vec3(.007), vec3(1.), k);",
                            {},
                            { map: (x as MeshLambertMaterial).map }
                        )
                    );
                    m.scale.setScalar(DIE);
                    m.add(hull(m, 1.12, 1.12, "#141210"), hull(m, 1.26, 1.26, "#ffffff"));
                }
            );
        }
    };
}
const tmp = new Color();
const hull = (m: Mesh, xz: number, y: number, color: string) => {
    const o = new Mesh(m.geometry, new MeshBasicMaterial({ color, side: BackSide }));
    o.scale.set(xz, y, xz);
    return o;
};

export const drehscheibeHud: HudSkin = {
    css: `.hd{font:900 18px 'Unbounded','Arial Black',sans-serif;color:#141210}
.hd button{background:#141210;color:#fff;border-radius:99px;box-shadow:0 0 0 3px #fff,0 0 0 6px #141210}
.hd .row{gap:20px}
@media (max-aspect-ratio:1/1){.hd .row{left:24px;right:24px;bottom:max(26px,env(safe-area-inset-bottom))}}
.hd button.owe{background:#ffd21a;color:#141210}
.hd button:disabled{background:#fff;color:#141210}
.hd small{font-size:11.5px}.hd .say{background:#ffd21a;border-radius:99px;padding:14px;box-shadow:0 0 0 3px #fff,0 0 0 6px #141210}`
};
