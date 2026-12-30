/**
 * Take A, "Plakat". The whole 3D scene is a two-colour screen print, pulled again for every other frame.
 *
 * Nothing in the scene has a colour. Every material writes how much ink of each plate it wants (red in .r, green in .g),
 * lit by one real lamp with real shadows. The post effect then does what a print shop does: screens each plate at its own
 * angle, prints it slightly beside the other, and lays the inks over pink stock. The count drives how much red is on the
 * sheet and how badly the plates sit.
 */
import { BlendFunction, Effect, EffectAttribute, EffectPass } from "postprocessing";
import {
    BackSide,
    CanvasTexture,
    CapsuleGeometry,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DataTexture,
    DirectionalLight,
    LinearFilter,
    Mesh,
    MeshBasicMaterial,
    type MeshLambertMaterial,
    PlaneGeometry,
    RepeatWrapping,
    Uniform,
    Vector2,
    Vector3,
    type MeshLambertMaterialParameters,
    type Texture
} from "three";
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

const FONT = "'Bowlby One','Arial Black',Impact,sans-serif",
    PAPER = "#ffb9c8",
    RED = "#ff3d1f",
    GREEN = "#006e54";
/** Pictures per second. Twelve is what a cartoon drawn on twos gets. */
const FPS = 12;
const DIE = 1.35,
    TOP_Y = (-TABLE.dieSize / 2) * (DIE - 1);

const printShader = /* glsl */ `
uniform vec2 uOff[2];
uniform vec2 uTwist;
uniform vec3 uInk[2];
uniform vec3 uPaper;
uniform sampler2D uGrain;
uniform float uPx, uSeed, uDot, uWear;
mat2 turn(float a){ float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
// Crosses, a colour patch and the margin belong to each plate, so they drift with it.
float marks(vec2 p, vec2 size){
    vec2 m = min(p, size - p);
    vec2 q = abs(m - 17.);
    float r = length(m - 17.);
    return max(step(min(q.x, q.y), .6) * step(max(q.x, q.y), 9.), step(abs(r - 5.), .7));
}
float plate(int i, vec2 px, float ang){
    vec2 size = resolution / uPx, c = px / uPx;
    c = turn(i == 0 ? uTwist.x : uTwist.y) * (c - size * .5) + size * .5 - (i == 0 ? uOff[0] : uOff[1]);
    vec4 grain = texture2D(uGrain, c / 210. + float(i) * .37 + uSeed);
    vec2 edge = min(c, size - c) - 9. - grain.b * 2.2;
    float inside = smoothstep(0., .8, min(edge.x, edge.y));
    vec4 s = texture2D(inputBuffer, c / size);
    float want = (i == 0 ? s.r : s.g) * inside;
    want = max(want, 0.);
    vec2 q = turn(ang) * c * 6.2832 / uDot;
    float t = .5 + .25 * (cos(q.x) + cos(q.y)), aa = 1.5 / (uDot * uPx) + .02;
    // Full tone stays full and bare paper stays bare, so type keeps its edge.
    float ink = smoothstep(t - aa, t + aa, want) * smoothstep(.03, .09, want);
    ink = mix(ink, 1., smoothstep(.86, .95, want));
    // The roller never lays it down evenly.
    float fine = texture2D(uGrain, c / 61. - uSeed * 1.7).g;
    float tooth = texture2D(uGrain, c / 97. + uSeed).a;
    ink *= 1. - smoothstep(.45, .8, grain.r) * smoothstep(.35, 1., tooth) * .34 * uWear - smoothstep(.86, .9, fine + uWear * .03) * .75;
    return clamp(ink, 0., 1.);
}
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
    vec2 px = uv * resolution;
    float r = plate(0, px, .26), g = plate(1, px, 1.31);
    float fibre = texture2D(uGrain, px / uPx / 170.).b * .5 + texture2D(uGrain, px / uPx / 23.).a * .5;
    vec3 col = uPaper * (1. - .1 * (fibre - .35));
    col *= mix(vec3(1.), uInk[0], r * .985);
    col *= mix(vec3(1.), uInk[1], g * .99);
    outputColor = vec4(col, 1.);
}`;

class Print extends Effect {
    constructor(grain: Texture) {
        super("Print", printShader, {
            attributes: EffectAttribute.CONVOLUTION,
            blendFunction: BlendFunction.SRC,
            uniforms: new Map<string, Uniform>([
                ["uOff", new Uniform([new Vector2(), new Vector2()])],
                ["uTwist", new Uniform(new Vector2())],
                [
                    "uInk",
                    new Uniform([new Color(RED), new Color(GREEN)].map(c => new Vector3(c.r, c.g, c.b)))
                ],
                ["uPaper", new Uniform(new Vector3(...new Color(PAPER).toArray()))],
                ["uGrain", new Uniform(grain)],
                ["uPx", new Uniform(1)],
                ["uSeed", new Uniform(0)],
                ["uDot", new Uniform(6)],
                ["uWear", new Uniform(1)]
            ])
        });
    }
    u<T = number>(k: string) {
        return this.uniforms.get(k) as Uniform<T>;
    }
}

/** r: broad blotches, g: pinholes, b: medium, a: fine tooth. Tiles. */
function grain(n = 256) {
    const d = new Uint8Array(n * n * 4),
        noise = (cells: number) => {
            const g = Float32Array.from({ length: cells * cells }, Math.random),
                at = (x: number, y: number) => g[(y % cells) * cells + (x % cells)]!;
            return (x: number, y: number) => {
                const u = (x / n) * cells,
                    v = (y / n) * cells,
                    i = Math.floor(u),
                    j = Math.floor(v),
                    a = smooth(0, 1, u - i),
                    b = smooth(0, 1, v - j);
                return mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b);
            };
        },
        n1 = noise(7),
        n2 = noise(19),
        n3 = noise(90),
        n4 = noise(48);
    for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
            const i = (y * n + x) * 4;
            d[i] = 255 * (n1(x, y) * 0.55 + n2(x, y) * 0.3 + n3(x, y) * 0.15);
            d[i + 1] = 255 * (n3(x, y) * 0.7 + n2(x, y) * 0.3);
            d[i + 2] = 255 * n4(x, y);
            d[i + 3] = 255 * Math.random();
        }
    const t = new DataTexture(d, n, n);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.minFilter = t.magFilter = LinearFilter;
    t.needsUpdate = true;
    return t;
}

/** `body` sets `ink` (red, green: 0 to 1). See `litMaterial` for what it can read. */
const plateMaterial = (
    body: string,
    uniforms: Uniforms = {},
    p: MeshLambertMaterialParameters = {},
    head = ""
) =>
    litMaterial(`vec2 ink = vec2(0.);\n${body}\npx = vec3(clamp(ink, 0., 1.), 0.);`, uniforms, p, head);
const flat = (r: number, g: number, p = {}) =>
    new MeshBasicMaterial({ color: new Color().setRGB(r, g, 0), ...p });

/** Eight players, two inks. Pattern does the work of colour. */
const COATS = [
    "ink = vec2(1., 0.);",
    "ink = vec2(0., .82);",
    "ink = vec2(step(0., sin(O.y * 17.)), 0.);",
    "ink = vec2(1., step(.0, sin(atan(O.z, O.x) * 6.)));",
    "ink = vec2(0., step(0., sin(O.y * 17.)));",
    "ink = vec2(step(0., sin(O.y * 13.) * sin(atan(O.z, O.x) * 4.)), 0.);",
    "ink = vec2(0.);",
    "ink = O.y > .05 ? vec2(1., 0.) : vec2(0., .82);"
];

/** Whose turn: one ray of the sunburst turns dark, like the hand of a clock. */
const BEAM = /* glsl */ `
uniform float uTurn, uTurnOn;
float beam(vec2 p){
    float off = abs(mod(atan(p.y, p.x) - uTurn + 9.42478, 6.28318) - 3.14159);
    return uTurnOn * smoothstep(.012, -.012, off - .2);
}`;
const FLOOR = /* glsl */ `
float rad = length(W.xz), a = atan(W.z, W.x);
float s = sin(a * 14.), ray = smoothstep(-1., 1., s / (fwidth(s) + 1e-4));
float reach = 5. + uHeat * 17.;
ink.r = ray * smoothstep(reach, reach - 6.5, rad) * smoothstep(0., .12, uHeat);
ink.r = max(ink.r, smoothstep(.62, 1., uHeat) * (1. - .35 * (1. - ray)));
ink = mix(ink, vec2(uHeat, 1.), beam(W.xz));
ink.g = max(ink.g, 1. - smoothstep(.1, .5, L));`;

const TOP = /* glsl */ `
vec2 p = vec2(W.x, -W.z);
float rad = length(p), n = floor(uCount + 1e-3), f = max(0., uCount - n);
float d = glyph(n, p - vec2(0., f * 9.2));
if (f > .001) d = min(d, glyph(n + 1., p - vec2(0., (f - 1.) * 9.2)));
float sh = 0.;
{ vec2 o = vec2(.34, .34); float e = glyph(n, p - vec2(0., f * 9.2) + vec2(-o.x, o.y)); if (f > .001) e = min(e, glyph(n + 1., p - vec2(0., (f - 1.) * 9.2) + vec2(-o.x, o.y))); sh = smoothstep(.03, -.03, e); }
float in_ = smoothstep(.025, -.025, d);
ink.r = mix(.1 + .12 * rad / 5., 1., pow(uHeat, .8));
ink.r = max(ink.r, sh * (1. - in_));
// A hair of bare paper round the figure keeps it readable on solid red, and shows every slip of the plates.
ink.r *= 1. - smoothstep(.62, .75, uHeat) * smoothstep(.2, .17, d) * (1. - in_);
ink.g = in_;
float rim = smoothstep(4.72, 4.74, rad);
ink = mix(ink, vec2(uHeat, 1.), rim);
ink.g = max(ink.g, 1. - smoothstep(.1, .5, L));`;

export function plakat(): Act {
    const count = new Crank(),
        off = [new Vector2(), new Vector2()],
        U = {
            uCount: { value: 0 },
            uHeat: { value: 0 },
            uTurn: { value: Math.PI / 2 },
            uTurnOn: { value: 0 }
        };
    let print: Print,
        ready = false,
        reframe = () => {},
        tick = -1,
        t = 0,
        slip = 0,
        jolt = 0,
        stamp: { m: Mesh; show(text: string, w: number, h: number, red?: boolean): void },
        run = 0;
    const words: Mesh[] = [],
        uLoud = { value: 0 };

    const tags = new Tags({
        w: 3.4,
        h: 1.4,
        y: 0.02,
        gap: 1.75,
        edge: 7.4,
        setup: m => void (m.material.depthTest = false),
        draw(g, p, on, w, h, v) {
            // A pasted label: legible on rays, shadows and solid red alike.
            const dead = v.phase !== "lobby" && p.lives <= 0,
                [ink, paper] = on ? ["#000", "#0f0"] : ["#0f0", "#000"],
                r = h * 0.105,
                step = r * 2.5;
            g.font = `${h * 0.44}px ${FONT}`;
            const tw = Math.min(w * 0.84, g.measureText(p.name).width),
                bw = Math.max(tw + h * 0.3, step * 6 + h * 0.2),
                x0 = (w - bw) / 2;
            g.fillStyle = "#0f0";
            g.fillRect(x0 - h * 0.05, 0, bw + h * 0.1, h);
            g.fillStyle = paper;
            g.fillRect(x0, h * 0.05, bw, h * 0.9);
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.fillStyle = ink;
            g.fillText(p.name, w / 2, h * (dead ? 0.53 : 0.35), w * 0.84);
            if (dead) {
                g.fillRect(x0 + h * 0.08, h * 0.44, bw - h * 0.16, h * 0.13);
                return;
            }
            for (let i = 0; i < 6; i++) {
                g.beginPath();
                g.arc(w / 2 + (i - 2.5) * step, h * 0.77, i < p.lives ? r : r * 0.32, 0, 7);
                g.fill();
            }
        }
    });

    const settle = (v: View, ctx: Ctx) => {
        run++;
        count.set(v.total);
        slip = 0;
        U.uTurnOn.value = v.turn ? 1 : 0;
        if (v.turn) U.uTurn.value = sector(ctx, v.turn);
        stamp.m.visible = false;
        if (v.phase === "over" && v.winner) crown(v);
    };
    const crown = (v: View) => {
        const n = v.players.find(p => p.id === v.winner)?.name ?? "";
        stamp.show(n.toUpperCase(), 8.4, 3.4);
    };
    const slam = (ctx: Ctx, tilt: number) => {
        stamp.m.rotation.y = tilt;
        return ctx.clock.tween(
            170,
            k => {
                stamp.m.scale.setScalar(mix(CALM ? 1 : 2.1, 1, k));
                stamp.m.position.y = mix(CALM ? 0.06 : 5, 0.06, k);
            },
            ease.in
        );
    };

    return {
        name: "plakat",
        async init(ctx) {
            const { stage } = ctx,
                { scene, composer } = stage,
                high = stage.quality === "high";
            await fonts(`100px 'Bowlby One'`);
            const atlas = numerals(
                () => `200px ${FONT}`,
                n => (n < 10 ? [6.4, 7.7] : [8.3, 5.9]),
                6,
                high ? 224 : 160
            );
            const uni: Uniforms = { ...U, uGlyphs: { value: atlas.tex } };
            const head = `uniform float uCount, uHeat;\n${BEAM}\n`;

            // The lamp hangs low on the left, so shadows are long enough to be a shape.
            const sun = new DirectionalLight("#fff", Math.PI);
            sun.position.set(-9, 8.2, -4);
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
            const floor = new Mesh(
                new PlaneGeometry(160, 160).rotateX(-Math.PI / 2),
                plateMaterial(FLOOR, uni, {}, head)
            );
            floor.position.y = -0.8;
            const disc = new Mesh(
                new CylinderGeometry(TABLE.radius, TABLE.radius, 1.4, 96),
                flat(0, 1)
            );
            disc.position.y = TOP_Y - 0.72;
            const top = new Mesh(
                new CircleGeometry(TABLE.radius, 96).rotateX(-Math.PI / 2),
                plateMaterial(TOP, uni, {}, head + atlas.glsl)
            );
            // The die is printed a third bigger than it is, so the top drops by what that adds underneath.
            top.position.y = TOP_Y;
            for (const m of [floor, top]) m.receiveShadow = true;
            disc.castShadow = true;
            scene.add(sun, floor, disc, top);
            scene.background = new Color(0, 0, 0);

            // The name of the game is part of the sheet. It stays faint until turning it down is allowed.
            for (const text of ["OWE", "DRAHN"]) {
                const c = Object.assign(document.createElement("canvas"), { width: 1024, height: 320 });
                fitText(c.getContext("2d")!, text, `200px ${FONT}`, 4, 4, 1016, 312);
                const map = new CanvasTexture(c);
                map.anisotropy = 8;
                const m = new Mesh(
                    new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
                    plateMaterial(
                        `ink = mix(vec2(.42 + uHeat * .1, 0.), vec2(1., 1.), uLoud); ink.g = max(ink.g, 1. - smoothstep(.1, .5, L)); ink *= 1. - beam(W.xz);`,
                        { ...U, uLoud },
                        { map, transparent: true, depthWrite: false, color: "#fff" },
                        `uniform float uHeat, uLoud;${BEAM}`
                    )
                );
                // The canvas is black on clear: only its alpha matters.
                (m.material as MeshLambertMaterial).onBeforeCompile = (orig => (s, r) => {
                    orig.call(m.material, s, r);
                    s.fragmentShader = s.fragmentShader.replace(
                        "#include <map_fragment>",
                        "diffuseColor.a *= texture2D(map, vMapUv).a;"
                    );
                })((m.material as MeshLambertMaterial).onBeforeCompile);
                m.position.y = -0.78;
                m.renderOrder = 1;
                m.receiveShadow = true;
                words.push(m);
                scene.add(m);
            }

            {
                const c = Object.assign(document.createElement("canvas"), { width: 1024, height: 448 }),
                    g = c.getContext("2d")!,
                    map = new CanvasTexture(c);
                map.anisotropy = 8;
                const m = new Mesh(
                    new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
                    new MeshBasicMaterial({ map, transparent: true, depthTest: false })
                );
                m.renderOrder = 9;
                m.visible = false;
                scene.add(m);
                stamp = {
                    m,
                    show(text, w, h, red) {
                        g.clearRect(0, 0, 1024, 448);
                        g.fillStyle = red ? "#ff0" : "#000";
                        g.fillRect(0, 0, 1024, 448);
                        g.fillStyle = red ? "#000" : "#ff0";
                        g.fillRect(18, 18, 988, 412);
                        g.fillStyle = red ? "#ff0" : "#f00";
                        fitText(g, text, `200px ${FONT}`, 52, 52, 920, 344);
                        map.needsUpdate = true;
                        m.geometry.dispose();
                        m.geometry = new PlaneGeometry(w, h).rotateX(-Math.PI / 2);
                        m.scale.setScalar(1);
                        m.position.set(0, 0.06, 0);
                        m.rotation.y = 0.12;
                        m.visible = true;
                    }
                };
            }

            print = new Print(grain());
            print.u<Vector2[]>("uOff").value = off;
            ownPress(stage, new EffectPass(stage.camera, print));

            // Drawn on twos: the scene is only redrawn twelve times a second, the sheet in between is the same sheet.
            const draw = composer.render.bind(composer),
                scenePass = composer.passes[0]!;
            composer.render = dt => {
                const now = Math.floor(t * FPS);
                scenePass.enabled = now !== tick;
                if (scenePass.enabled) {
                    tick = now;
                    pull(ctx, now);
                }
                draw(dt);
            };
            reframe = frame(ctx, 7.35, [66, 54], 17.4, [1.7, 0.75]);
            ready = true;
        },
        sync(v, ctx) {
            settle(v, ctx);
        },
        on: {
            started(_e, ctx) {
                settle(ctx.view(), ctx);
                U.uTurnOn.value = 0;
            },
            rolled() {
                if (stamp.m.visible) stamp.m.visible = false;
            },
            async settled(e, ctx) {
                jolt = CALM ? 0 : 1;
                if (!e.counted) {
                    stamp.show("GRATIS", 4.6, 1.7, true);
                    stamp.m.position.set(1.9, 0.06, 3);
                    const r = ++run;
                    void ctx.clock.wait(1100).then(() => {
                        if (r === run) stamp.m.visible = false;
                    });
                    await ctx.clock.wait(320);
                    return;
                }
                await count.to(ctx, e.total, 180 + 65 * (e.total - e.before), ease.out);
            },
            async died(_e, ctx) {
                const r = ++run;
                stamp.show("HIN", 9, 5);
                await slam(ctx, 0.16);
                if (!CALM) ctx.rig.shake(0.55);
                await ctx.clock.wait(260);
                await ctx.clock.tween(420, k => (slip = k), ease.back);
                await ctx.clock.wait(650);
                if (r !== run) return;
                stamp.m.visible = false;
                await Promise.all([
                    count.to(ctx, 0, 800, ease.inOut),
                    ctx.clock.tween(800, k => (slip = 1 - k), ease.inOut)
                ]);
            },
            async owed(e, ctx) {
                run++;
                stamp.m.visible = false;
                await count.to(ctx, e.from + 0.35, 260, ease.out);
                await count.to(ctx, 0, 1500, ease.inOut);
                jolt = CALM ? 0 : 0.6;
                await ctx.clock.wait(150);
            },
            async turn(e, ctx) {
                const from = U.uTurnOn.value ? U.uTurn.value : sector(ctx, e.id),
                    by = shortWay(sector(ctx, e.id) - from);
                U.uTurnOn.value = 1;
                await ctx.clock.tween(360, k => (U.uTurn.value = from + by * k), ease.inOut);
            },
            async over(_e, ctx) {
                run++;
                U.uTurnOn.value = 0;
                count.set(0);
                crown(ctx.view());
                await slam(ctx, 0.12);
                jolt = CALM ? 0 : 1;
            },
            reset(_e, ctx) {
                settle(ctx.view(), ctx);
            }
        },
        update(dt, now, ctx) {
            t = now;
            jolt = Math.max(0, jolt - dt * 4);
            // Frames already run while the fonts load.
            if (!ready) return;
            reframe();
            tags.update(ctx);
            dress(
                ctx,
                (m, look) => {
                    m.material = plateMaterial(
                        `${COATS[look] ?? COATS[0]} ink.g = max(ink.g, smoothstep(.75, .0, L));`
                    );
                    m.castShadow = true;
                    m.geometry = new CapsuleGeometry(0.58, 0.92, 8, 28).translate(0, 0.24, 0);
                    // A dark line, then a rim of bare paper: every figure is a cut-out.
                    m.add(outline(m, 1.13, 1.06), outline(m, 1.27, 1.12, 0));
                },
                m => {
                    m.material = m.material.map(x =>
                        plateMaterial(
                            // White card, dark pips. The free 3 keeps its own colour: red pips.
                            `float k = 1. - smoothstep(.2, .7, diffuseColor.r); ink = diffuseColor.g > diffuseColor.r * 1.6 && diffuseColor.g > .25 ? vec2(k, 0.) : vec2(0., k); ink.g = max(ink.g, step(L, .3) * .3);`,
                            {},
                            { map: (x as MeshLambertMaterial).map }
                        )
                    );
                    m.scale.setScalar(DIE);
                    m.add(outline(m, 1.13, 1.13), outline(m, 1.26, 1.26, 0));
                }
            );
        }
    };

    /** Set up everything that changes from one printed sheet to the next. */
    function pull(ctx: Ctx, n: number) {
        const v = ctx.view(),
            c = count.c,
            heat = clamp(c / 15),
            r = (k: number) => {
                const x = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453;
                return x - Math.floor(x) - 0.5;
            },
            tall = ctx.stage.camera.aspect < 1;
        U.uCount.value = c;
        U.uHeat.value = heat;
        const bad = heat ** 2.2 * 7.5 + slip * 30 + jolt * 4,
            shiver = CALM ? 0 : smooth(9, 15, c) * 3.4 + jolt * 9 + slip * 10;
        off[0]!.set(0.5 + bad * 0.9 + r(1) * shiver, -0.4 - bad * 0.55 + r(2) * shiver);
        off[1]!.set(-0.4 - bad * 0.45 + r(3) * shiver * 0.5, 0.3 + bad * 0.3 + r(4) * shiver * 0.5);
        print
            .u<Vector2>("uTwist")
            .value.set(heat ** 3 * 0.012 + slip * 0.07, -(heat ** 3) * 0.006 - slip * 0.03);
        print.u("uPx").value = ctx.stage.renderer.getPixelRatio();
        print.u("uDot").value = mix(5.2, 7.4, heat);
        print.u("uWear").value = 0.7 + heat * 0.7;
        // A new sheet every fourth picture: enough to feel alive, too slow to crawl.
        print.u("uSeed").value = CALM ? 0 : (Math.floor(n / 4) * 0.618) % 1;
        const loud = v.phase === "playing" && c >= 9.99 ? 1 : 0;
        uLoud.value = loud;
        words.forEach((m, i) => {
            if (tall) {
                m.scale.set(12.6, 1, i ? 3.7 : 4.8);
                m.position.set(0, -0.78, i ? 11.6 : -12.9);
            } else {
                m.scale.set(5, 1, 3.6);
                m.position.set(i ? 8.6 : -8.6, -0.78, -6.2);
            }
        });
    }
}

const outline = (m: Mesh, xz: number, y: number, g = 1) => {
    const o = new Mesh(m.geometry, flat(0, g, { side: BackSide }));
    o.scale.set(xz, y, xz);
    return o;
};

export const plakatHud: HudSkin = {
    css: `.hd{font:400 21px 'Bowlby One','Arial Black',sans-serif;color:#0b3f31}
.hd button{background:#0b4636;color:#ffb9c8;box-shadow:4px 4px 0 #ff3d1f}
.hd button.owe{background:#ff3d1f;color:#ffe3e8;box-shadow:4px 4px 0 #0b4636}
.hd button:disabled{background:#ffb9c8;color:#0b4636;box-shadow:inset 0 0 0 3px #0b4636}
.hd small{font-size:12px;letter-spacing:.02em}.hd .say{background:#0b4636;color:#ffb9c8;padding:12px}`
};
