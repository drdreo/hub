/**
 * Take a, "Nach der Sperrstund". The table is one big wooden screw in a tavern that closed hours ago.
 * Every counted roll turns it 1/17 and lifts it towards the only lamp still on. Over 15 it hits the lamp.
 *
 * The table top stays on y = 0, as the contract asks. The room is what moves: it sinks, and the camera follows a
 * part of the way, which looks exactly like a table on its way up.
 */
import {
    AdditiveBlending,
    BackSide,
    BoxGeometry,
    CircleGeometry,
    Color,
    CustomBlending,
    CylinderGeometry,
    DstColorFactor,
    DirectionalLight,
    DoubleSide,
    Fog,
    Group,
    HemisphereLight,
    InstancedMesh,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    OneFactor,
    OneMinusSrcAlphaFactor,
    PlaneGeometry,
    PointLight,
    ShaderMaterial,
    SphereGeometry,
    SpotLight,
    TorusGeometry,
    Vector2,
    Vector3,
    type BufferGeometry
} from "three";
import { ToneMappingMode } from "postprocessing";
import { MAX_PLAYERS } from "../../src/game/engine.ts";
import type { Act, Ctx } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import {
    boxUv,
    calm,
    clamp,
    cyl,
    fbm,
    fonts,
    lathe,
    Framer,
    M4,
    merge,
    mix,
    noise,
    paint,
    picture,
    planar,
    put,
    reflections,
    rideAlong,
    rng,
    Slab,
    smooth,
    Swing,
    TAU,
    thread,
    wood
} from "./kit.ts";

const SLOTS = 17,
    STEP = 0.27,
    SLOT = TAU / SLOTS,
    /** Lamp rim above the table at zero. */ LAMP = 6.5,
    FLOOR = -2.7,
    DEAD = 16;
const riseAt = (c: number) => (c <= 15 ? c * STEP : 15 * STEP + (c - 15) * 1.55);

const S3 = new Vector3();
/** Seats shrink so that thirty fit round one table. */
export const seatSize = (n: number) => (n > 8 ? Math.min(0.7, 19 / n) : n > 6 ? 0.78 : n > 4 ? 0.9 : 1);

/** The still table: a ring that starts bottom left and climbs clockwise to bottom right, like a volume knob. */
export const RING = {
    from: (128 / 180) * Math.PI,
    step: (284 / 180 / 15) * Math.PI,
    out: 4.84,
    /** Slots get deeper as it gets worse. */ inner: (n: number) => 4.02 - 0.5 * clamp(n / 15),
    at: (n: number) => (128 / 180) * Math.PI + n * ((284 / 180 / 15) * Math.PI)
};

function tableTop(px: number, still = false) {
    const s = new Slab(px, px),
        U = px / 10,
        C = px / 2,
        r = rng(5);
    wood(s, {
        planks: 7,
        dark: "#3b2212",
        mid: "#8d5a2d",
        light: "#c6925a",
        seed: 21,
        rings: 7,
        gap: 0.8
    });
    // Sixty years of elbows: pale and polished where hands go, dark and greasy in between.
    s.each((x, y, i) => {
        const dx = (x - C) / U,
            dy = (y - C) / U,
            R = Math.hypot(dx, dy),
            n = fbm(dx * 0.9 + 40, dy * 0.9 + 12);
        s.scale(i, mix(0.72, 1.12, smooth(0.32, 0.66, n)) * mix(1, 0.62, smooth(4.3, 4.95, R)));
        s.rough[i]! += (n - 0.5) * -0.5;
    });
    const at = (g: CanvasRenderingContext2D, a: number, R: number, fn: () => void) => {
        g.save();
        g.translate(C + Math.cos(a) * R * U, C + Math.sin(a) * R * U);
        g.rotate(a - Math.PI / 2);
        g.scale(U, U);
        fn();
        g.restore();
    };
    const ring = (
        g: CanvasRenderingContext2D,
        x: number,
        y: number,
        R: number,
        w: number,
        a0 = 0,
        a1 = TAU
    ) => {
        g.lineWidth = w * U;
        g.beginPath();
        g.arc(C + x * U, C + y * U, R * U, a0, a1);
        g.stroke();
    };
    // Rings left by wet glasses.
    s.stamp(
        g => {
            for (let i = 0; i < 9; i++) {
                const a = r() * TAU,
                    R = 1.2 + r() * 3;
                g.globalAlpha = 0.35 + r() * 0.5;
                ring(
                    g,
                    Math.cos(a) * R,
                    Math.sin(a) * R,
                    0.34 + r() * 0.12,
                    0.035 + r() * 0.03,
                    r() * 3,
                    4 + r() * 3
                );
            }
        },
        px / 900,
        (k, i) => (s.scale(i, 1 - k * 0.45), (s.rough[i]! += k * 0.2))
    );
    const carve = (
        draw: (g: CanvasRenderingContext2D) => void,
        depth: number,
        dirt: number,
        soft = px / 640
    ) =>
        s.stamp(draw, soft, (k, i, raw) => {
            s.h[i]! -= k * depth;
            // Fresh wood on the lip, old dirt in the floor of the cut.
            const lip = clamp(k * 3) * (1 - raw);
            s.tint(i, 0.82, 0.62, 0.38, lip * 0.22);
            s.scale(i, 1 - Math.min(1, raw * (0.45 + k * 0.6)) * dirt);
            s.rough[i] = mix(s.rough[i]!, 0.95, raw);
        });
    carve(
        g => {
            if (still) {
                g.lineWidth = 0.05 * U;
                for (let n = 0; n <= 15; n++) {
                    const a = RING.at(n - 0.5),
                        b = RING.at(n + 0.5),
                        R = RING.inner(n);
                    g.beginPath();
                    g.arc(C, C, R * U, a, b);
                    g.arc(C, C, RING.out * U, b, a, true);
                    g.closePath();
                    g.stroke();
                }
                return;
            }
            ring(g, 0, 0, 3.3, 0.055);
            ring(g, 0, 0, 4.86, 0.05);
            g.lineWidth = 0.045 * U;
            for (let n = 0; n < SLOTS; n++) {
                const a = Math.PI / 2 + (n + 0.5) * SLOT;
                g.beginPath();
                g.moveTo(C + Math.cos(a) * 3.3 * U, C + Math.sin(a) * 3.3 * U);
                g.lineTo(C + Math.cos(a) * 4.86 * U, C + Math.sin(a) * 4.86 * U);
                g.stroke();
            }
        },
        7,
        0.85
    );
    // Danger zone: ox-blood paint, long since rubbed thin.
    s.stamp(
        g => {
            if (still) {
                for (let n = 10; n <= 15; n++) {
                    const a = RING.at(n - 0.5) + 0.01,
                        b = RING.at(n + 0.5) - 0.01;
                    g.beginPath();
                    g.arc(C, C, (RING.inner(n) + 0.04) * U, a, b);
                    g.arc(C, C, (RING.out - 0.04) * U, b, a, true);
                    g.fill();
                }
                return;
            }
            g.beginPath();
            const a = Math.PI / 2 + 9.5 * SLOT + 0.012,
                b = Math.PI / 2 + 15.5 * SLOT - 0.012;
            g.arc(C, C, 4.82 * U, a, b);
            g.arc(C, C, 3.34 * U, b, a, true);
            g.fill();
        },
        0,
        (k, i) => {
            const x = i % px,
                y = (i / px) | 0,
                w = smooth(0.2, 0.44, fbm(x / U / 0.5, y / U / 0.5) * 0.62 + s.h[i]! * 0.12 + 0.12);
            const lum = 0.55 + s.rgb[i * 3]! * 0.75;
            s.tint(i, 0.56 * lum, 0.115 * lum, 0.07 * lum, k * w * 0.9);
        }
    );
    const numerals = (g: CanvasRenderingContext2D, from: number, to: number) => {
        g.textAlign = "center";
        g.textBaseline = "alphabetic";
        // On the still table every number stands upright for whoever looks at it, and grows with the danger.
        if (still) {
            for (let n = from; n <= to; n++) {
                const R = (RING.inner(n) + RING.out) / 2,
                    k = mix(0.74, 1.2, clamp(n / 15));
                g.save();
                g.translate(C + Math.cos(RING.at(n)) * R * U, C + Math.sin(RING.at(n)) * R * U);
                g.scale(U * k, U * k);
                g.font = "900 1.12px 'Grenze Gotisch', 'Georgia', serif";
                g.fillText(String(n), 0, 0.36);
                g.restore();
            }
            return;
        }
        for (let n = from; n <= to; n++)
            at(g, Math.PI / 2 + n * SLOT, 4.08, () => {
                g.font = "900 1.5px 'Grenze Gotisch', 'Georgia', serif";
                const w = g.measureText(String(n)).width;
                g.scale(Math.min(1, 1.22 / w), 1);
                g.fillText(String(n), 0, 0.5);
            });
    };
    carve(g => numerals(g, 0, 9), 11, 0.93);
    carve(g => numerals(g, 10, 15), 11, 0.12);
    // The painted ones are inlaid with bone so they read on red.
    s.stamp(
        g => numerals(g, 10, 15),
        0,
        (k, i) => s.tint(i, 0.93, 0.84, 0.66, k * 0.94)
    );
    // Slot 17: nobody ever wants to see it. A skull with one tooth missing.
    const skull = (g: CanvasRenderingContext2D) =>
        at(g, Math.PI / 2 + DEAD * SLOT, 4.08, () => {
            g.beginPath();
            g.ellipse(0, -0.14, 0.45, 0.42, 0, 0, TAU);
            g.rect(-0.26, 0.1, 0.52, 0.36);
            g.fill();
            g.globalCompositeOperation = "destination-out";
            for (const sx of [-1, 1]) {
                g.beginPath();
                g.ellipse(sx * 0.18, -0.1, 0.12, 0.14, sx * 0.3, 0, TAU);
                g.fill();
            }
            g.beginPath();
            g.moveTo(0, 0.04);
            g.lineTo(0.07, 0.17);
            g.lineTo(-0.07, 0.17);
            g.fill();
            g.fillRect(-0.15, 0.3, 0.035, 0.2);
            g.fillRect(-0.01, 0.27, 0.13, 0.22);
            g.globalCompositeOperation = "source-over";
        });
    if (still)
        carve(
            g => {
                g.save();
                g.translate(C - 0.45 * U, C + 4.3 * U);
                g.scale(U, U);
                g.textAlign = "center";
                g.font = "900 0.72px 'Grenze Gotisch', serif";
                g.fillText("owe drahn", 0, 0.2);
                g.restore();
            },
            9,
            0.9
        );
    else carve(skull, 10, 0.95);
    // Tally strokes, a name crossed out, and a complaint.
    carve(
        g => {
            const tally = (a: number, R: number, n: number, tilt: number) =>
                at(g, a, R, () => {
                    g.rotate(tilt);
                    g.lineWidth = 0.032;
                    for (let i = 0; i < n; i++) {
                        const five = i % 5 === 4,
                            x = Math.floor(i / 5) * 0.62 + (i % 5) * 0.1;
                        g.beginPath();
                        if (five) (g.moveTo(x - 0.5, 0.2 + r() * 0.05), g.lineTo(x - 0.02, -0.18));
                        else
                            (g.moveTo(x + r() * 0.03, -0.18 + r() * 0.05),
                                g.lineTo(x + r() * 0.03, 0.2));
                        g.stroke();
                    }
                });
            tally(2.5, 2.7, 13, 0.2);
            tally(5.9, 2.5, 9, -0.35);
            tally(4.1, 2.2, 5, 0.5);
            tally(0.7, 2.75, 7, 0.1);
            const words = (t: string, a: number, R: number, tilt: number, px2: number) =>
                at(g, a, R, () => {
                    g.rotate(tilt);
                    g.font = `700 ${px2}px 'Grenze Gotisch', serif`;
                    g.textAlign = "center";
                    g.fillText(t, 0, 0);
                });
            words("Resi + Sepp", 1.9, 2.55, -0.06, 0.42);
            words("oana geht no", 4.9, 2.75, 0.05, 0.36);
            at(g, 1.9, 2.55, () => {
                g.lineWidth = 0.04;
                g.beginPath();
                g.moveTo(0.18, -0.02);
                g.lineTo(0.95, -0.26);
                g.moveTo(0.2, -0.24);
                g.lineTo(0.93, -0.04);
                g.stroke();
            });
        },
        6,
        0.8,
        px / 1100
    );
    // Knife scratches.
    s.stamp(
        g => {
            for (let i = 0; i < 60; i++) {
                const x = C + (r() - 0.5) * 8 * U,
                    y = C + (r() - 0.5) * 8 * U,
                    a = r() * TAU,
                    l = (0.2 + r() * 1.1) * U;
                g.globalAlpha = 0.3 + r() * 0.6;
                g.lineWidth = Math.max(1, px / 1400);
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
        },
        0,
        (k, i) => ((s.h[i]! -= k * 1.6), s.tint(i, 0.78, 0.58, 0.36, k * 0.3))
    );
    return s.bake(px / 900);
}

/** Arrive, lean a quarter of a slot too far, settle. Never far enough to look like the next number. */
const nudge = (n: number) => (x: number) =>
    ease.out(Math.min(1, x / 0.72)) +
    (Math.sin(clamp((x - 0.5) / 0.5) * Math.PI) * 0.22) / Math.max(1, n);

export function spindel(
    o: {
        /** Where a figure's feet are. The base pawns stick out 0.8 below y=0. */ seatY?: number;
        /** Nothing turns or rises: the count climbs a ring of light in the table instead. */ still?: boolean;
        /** Somebody else frames the table. */ framed?: boolean;
    } = {}
): Act & { /** Dim everything, 0..1. */ dim(k: number): void } {
    const still = !!o.still;
    let dimmed = 1,
        ember: ShaderMaterial | undefined,
        marker: Group | undefined,
        hoods: Mesh[] = [];
    const seatY = o.seatY ?? -0.8;
    let room: Group,
        top: Group,
        lamp: Group,
        spot: SpotLight,
        bounce: PointLight,
        moon: DirectionalLight,
        hemi: HemisphereLight;
    let shade: MeshStandardMaterial,
        bulb: MeshBasicMaterial,
        scorch: ShaderMaterial,
        haze: ShaderMaterial,
        pane: MeshBasicMaterial;
    let stools: InstancedMesh,
        shafts: InstancedMesh,
        feet: InstancedMesh,
        glass: Group,
        minute: Mesh,
        pendulum: Mesh;
    let frame: Framer;
    let shown = 0,
        power = 1,
        focus = 0,
        dark = 0,
        clockTurn = 0,
        seatCount = 0;
    const swing = new Swing(5.5, 0.55),
        jitter = new Swing(60, 5);

    const apply = (ctx: Ctx, c: number) => {
        const da = (c - shown) * SLOT;
        shown = c;
        if (still) {
            if (ember) ember.uniforms["n"]!.value = c;
            if (marker) marker.rotation.y = -RING.at(clamp(c, 0, 15.4));
            return;
        }
        top.rotation.y = c * SLOT;
        room.position.y = -riseAt(c);
        rideAlong(ctx, da);
        placeStools(ctx);
    };
    const placeStools = (ctx: Ctx) => {
        const ps = ctx.view().players,
            spin = still ? 0 : shown * SLOT * 1.6;
        seatCount = ps.length;
        const size = seatSize(ps.length);
        for (let i = 0; i < MAX_PLAYERS; i++) {
            const p = ps[i];
            if (!p) {
                M4.makeScale(0, 0, 0);
                for (const m of [stools, shafts, feet]) m.setMatrixAt(i, M4);
                continue;
            }
            const { x, z } = ctx.seat(p.id).pos;
            M4.makeRotationY(spin + i)
                .scale(S3.set(size, 1, size))
                .setPosition(x, seatY, z);
            stools.setMatrixAt(i, M4);
            shafts.setMatrixAt(i, M4);
            M4.makeRotationY(i * 1.1)
                .scale(S3.set(size, 1, size))
                .setPosition(x, 0, z);
            feet.setMatrixAt(i, M4);
        }
        stools.instanceMatrix.needsUpdate =
            shafts.instanceMatrix.needsUpdate =
            feet.instanceMatrix.needsUpdate =
                true;
    };
    /** Crank the screw. */
    const crank = (ctx: Ctx, to: number, ms: number, e = ease.inOut) => {
        const from = shown;
        if (!o.framed) frame.go(to, ms * 1.25);
        return ctx.clock.tween(ms, k => apply(ctx, mix(from, to, k)), e);
    };
    const lean = (ctx: Ctx, id: string | null, amount: number, kick = 0) => {
        if (!id) return ((swing.tx = 0), (swing.tz = 0), undefined);
        const s = ctx.seat(id).inward;
        swing.tx = -s.x * amount;
        swing.tz = -s.z * amount;
        swing.kick(-s.x * kick, -s.z * kick);
    };

    const build = async (ctx: Ctx) => {
        const { stage } = ctx,
            { scene } = stage,
            low = stage.quality === "low";
        await fonts("family=Grenze+Gotisch:wght@700;900", [
            "900 40px 'Grenze Gotisch'",
            "700 40px 'Grenze Gotisch'"
        ]);
        stage.bloom.intensity = 0.55;
        stage.bloom.luminanceMaterial.threshold = 1.05;
        stage.vignette.darkness = 0.5;
        stage.tone.mode = ToneMappingMode.ACES_FILMIC;
        scene.background = new Color("#0b0d0b");
        const fog = (scene.fog = new Fog("#0b0d0b", 24, 46));
        scene.environment = reflections(ctx, s => {
            const box = (
                c: string,
                k: number,
                w: number,
                h: number,
                x: number,
                y: number,
                z: number
            ) => {
                const m = new Mesh(
                    new BoxGeometry(w, h, 0.2),
                    new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k), side: DoubleSide })
                );
                m.position.set(x, y, z);
                m.lookAt(0, 0, 0);
                s.add(m);
            };
            s.background = new Color("#0a0a08");
            box("#ffb765", 16, 1.6, 1.6, 0, 7, 0);
            box("#6f9aa8", 2.2, 3, 4, 7, 3, -8);
            box("#4a2c15", 0.7, 20, 20, 0, -7, 0);
        });
        scene.environmentIntensity = 0.7;

        const px = low ? 1024 : 2048,
            plank = new Slab(px / 2, px / 2);
        wood(plank, {
            planks: 4,
            dark: "#2c190d",
            mid: "#76491f",
            light: "#a87641",
            seed: 4,
            rings: 6,
            gap: 0.35
        });
        const pt = plank.bake(1.6, true),
            woodMat = (color: string, rough = 1) =>
                new MeshStandardMaterial({ ...pt, color, roughness: rough, vertexColors: true }),
            old = woodMat("#ffffff"),
            brass = new MeshStandardMaterial({ color: "#b98a3e", metalness: 1, roughness: 0.32 });
        const uv = (g: BufferGeometry, size: number, seed: number, tone = "#ffffff") =>
            paint(boxUv(g, size, seed), tone);

        // ---- the screw ----
        top = new Group();
        const face = new Mesh(
            planar(new CircleGeometry(4.87, low ? 64 : 128).rotateX(-Math.PI / 2), 5),
            new MeshStandardMaterial({
                ...tableTop(low ? 1024 : 1536, still),
                roughness: 0.9,
                normalScale: new Vector2(1.1, 1.1)
            })
        );
        face.receiveShadow = true;
        const edge = lathe(
            [
                [4.86, 0],
                [4.95, -0.03],
                [5, -0.1],
                [5, -0.42],
                [4.93, -0.52],
                [4.6, -0.56]
            ],
            96
        );
        {
            const u = edge.getAttribute("uv");
            for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 8, u.getY(i) * 0.3);
        }
        const drum = thread(4.78, 4.36, 8.4, STEP * SLOTS, 5, low ? 112 : 180, low ? 130 : 240);
        {
            // Waxed ridges, dark grease in the valleys.
            const p = drum.getAttribute("position"),
                c = paint(drum, "#ffffff").getAttribute("color");
            for (let i = 0; i < p.count; i++) {
                const k = smooth(4.36, 4.78, Math.hypot(p.getX(i), p.getZ(i)));
                c.setXYZ(i, mix(0.16, 1.9, k), mix(0.11, 1.6, k), mix(0.08, 1.3, k));
            }
        }
        const screw = new Mesh(merge([paint(edge, "#c9a988"), drum.translate(0, -0.5, 0)]), old);
        screw.castShadow = screw.receiveShadow = true;
        top.add(face, screw);

        // Scorch under the lamp: charred from 11 up, glowing edges at the very end.
        scorch = new ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: CustomBlending,
            blendSrc: OneFactor,
            blendDst: OneMinusSrcAlphaFactor,
            uniforms: { k: { value: 0 }, t: { value: 0 } },
            vertexShader: `varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
            fragmentShader: `varying vec2 p;uniform float k,t;
float h(vec2 v){return fract(sin(dot(v,vec2(41.3,289.1)))*43758.5);}
float n(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){float r=length(p)/2.5,e=n(p*3.)*.5+n(p*8.)*.3+n(p*vec2(22.,5.))*.2;
float edge=k*1.12-r-e*.42;float burn=smoothstep(0.,.32,edge)*.9;
float rim=smoothstep(0.,.05,edge)*(1.-smoothstep(.05,.17,edge));
float glow=rim*smoothstep(.55,1.,k)*(.6+.4*n(p*6.+t*.8));
gl_FragColor=vec4(vec3(2.3,.3,.02)*glow,burn);}`
        });
        const burn = new Mesh(new PlaneGeometry(5.4, 5.4), scorch);
        burn.rotation.x = -Math.PI / 2;
        burn.position.y = 0.006;
        burn.renderOrder = 1;
        if (!still) top.add(burn);
        else {
            // The ring lights up from inside the wood, slot by slot. One quad, one draw call.
            // It multiplies the wood instead of covering it, so carved numbers stay dark and bone ones flare.
            ember = new ShaderMaterial({
                transparent: true,
                depthWrite: false,
                blending: CustomBlending,
                blendSrc: DstColorFactor,
                blendDst: OneFactor,
                uniforms: {
                    n: { value: 0 },
                    t: { value: 0 },
                    power: { value: 1 },
                    from: { value: RING.from },
                    step: { value: RING.step }
                },
                vertexShader: `varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
                fragmentShader: `varying vec2 p;uniform float n,t,power,from,step;
float h(vec2 v){return fract(sin(dot(v,vec2(41.3,289.1)))*43758.5);}
float q(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){float r=length(p),a=atan(-p.y,p.x);a=mod(a-from+step*.5,6.2831853);
float s=a/step,i=floor(s);if(i>15.5||i<.5)discard;
float inner=4.02-.5*i/15.,e=min(min(r-inner,4.84-r),min(fract(s),1.-fract(s))*step*r);
float on=clamp(n-i+1.,0.,1.);if(e<0.||on<=0.)discard;
float soft=smoothstep(.02,.12,e),edge=1.-smoothstep(.03,.34,e);
float now=1.-clamp(abs(n-i),0.,1.);float bad=step1(i);
vec3 c=mix(vec3(1.,.56,.16),vec3(1.,.2,.1),bad);
float live=.86+.14*q(p*2.2+t*.35);
gl_FragColor=vec4(c*soft*on*power*live*(2.6+edge*2.4+now*2.6+bad*3.4),1.);}`.replace(
                    "step1(i)",
                    "i>9.5?1.:0."
                )
            });
            const glow = new Mesh(new PlaneGeometry(10, 10), ember);
            glow.rotation.x = -Math.PI / 2;
            glow.position.y = 0.008;
            glow.renderOrder = 1;
            // A brass pointer that slides along the inside of the ring.
            marker = new Group();
            const tip = new Mesh(
                merge([
                    put(new CylinderGeometry(0.2, 0.2, 0.1, 3), 0, 0, 0, 0, Math.PI / 2, 0),
                    put(new BoxGeometry(0.34, 0.08, 0.09), -0.24, 0, 0)
                ]),
                brass
            );
            tip.position.set(3.32, 0.05, 0);
            tip.castShadow = true;
            marker.add(tip);
            top.add(glow, marker);
        }

        // One schnapps nobody dares to finish, standing in the groove between 12 and 13.
        glass = new Group();
        const wall = new Mesh(
            lathe(
                [
                    [0, 0.05],
                    [0.13, 0.05],
                    [0.2, 0.5],
                    [0.215, 0.5],
                    [0.15, 0],
                    [0, 0]
                ],
                20
            ),
            new MeshStandardMaterial({
                color: "#dfe8df",
                roughness: 0.05,
                metalness: 0,
                transparent: true,
                opacity: 0.2,
                envMapIntensity: 3,
                side: DoubleSide,
                depthWrite: false
            })
        );
        const schnapps = new Mesh(
            cyl(0.178, 0.135, 0.28, 18),
            new MeshStandardMaterial({
                color: "#a8590f",
                emissive: "#a04a08",
                emissiveIntensity: 0.35,
                roughness: 0.25,
                envMapIntensity: 0.4
            })
        );
        schnapps.position.y = 0.2;
        schnapps.castShadow = true;
        glass.add(schnapps, wall);
        const ga = still ? Math.PI / 2 - 0.42 : Math.PI / 2 + 12.5 * SLOT;
        glass.position.set(Math.cos(ga) * 4.45, 0, Math.sin(ga) * 4.45);
        // On the still table that spot belongs to your own life die.
        if (!still) top.add(glass);
        scene.add(top);

        // ---- what the table frame carries: the brass sight and the stools ----
        const bar = (w: number, h: number, d: number, x: number, y: number, z: number) =>
            put(new BoxGeometry(w, h, d), x, y, z);
        const sight = new Mesh(
            merge([
                bar(0.075, 0.07, 1.72, -0.8, 0.06, 4.12),
                bar(0.075, 0.07, 1.72, 0.8, 0.06, 4.12),
                bar(1.675, 0.07, 0.075, 0, 0.06, 3.27),
                bar(1.675, 0.07, 0.11, 0, 0.06, 5.0),
                bar(1.1, 0.5, 0.07, 0, -0.17, 5.09),
                put(new CylinderGeometry(0.17, 0.17, 0.09, 3), 0, 0.07, 3.08, 0, 0, 0),
                put(new SphereGeometry(0.06, 10, 8), -0.42, -0.2, 5.14),
                put(new SphereGeometry(0.06, 10, 8), 0.42, -0.2, 5.14)
            ]),
            brass
        );
        sight.castShadow = true;
        if (!still) scene.add(sight);
        const seat = uv(cyl(0.62, 0.56, 0.16, 24), 2.4, 3, "#c79a6c").translate(0, -0.08, 0),
            rod = thread(0.17, 0.12, 9, 0.62, 2, low ? 14 : 22, low ? 90 : 150).translate(0, -0.16, 0);
        stools = new InstancedMesh(seat, old, MAX_PLAYERS);
        shafts = new InstancedMesh(paint(rod, "#8f6a45"), old, MAX_PLAYERS);
        const legs: BufferGeometry[] = [
            uv(cyl(0.26, 0.3, 0.42, 12), 2, 1, "#9b6f49").translate(0, FLOOR + 1.25, 0)
        ];
        for (let i = 0; i < 3; i++) {
            const a = (i / 3) * TAU,
                g = uv(cyl(0.075, 0.095, 1.5, 8), 2, i, "#9b6f49");
            legs.push(
                put(
                    put(g, 0, 0, 0, 0, 0, 0.5),
                    Math.cos(a) * 0.52,
                    FLOOR + 0.62,
                    Math.sin(a) * -0.52,
                    0,
                    a,
                    0
                )
            );
        }
        feet = new InstancedMesh(merge(legs), old, MAX_PLAYERS);
        for (const m of [stools, shafts, feet]) {
            m.castShadow = m.receiveShadow = true;
            m.frustumCulled = false;
        }
        scene.add(stools, shafts);

        // ---- the room, which does the moving ----
        room = new Group();
        room.add(feet);
        const solid: BufferGeometry[] = [],
            B = (
                w: number,
                h: number,
                d: number,
                x: number,
                y: number,
                z: number,
                tone: string,
                seed: number,
                ry = 0
            ) => solid.push(put(uv(new BoxGeometry(w, h, d), 3.4, seed, tone), x, y, z, 0, ry, 0));
        // The nut the screw runs in: staves and a chamfer.
        const nut = lathe(
            [
                [4.84, -1.02],
                [5.42, -1.02],
                [5.56, -1.16],
                [5.6, FLOOR]
            ],
            20
        );
        solid.push(uv(nut, 2.6, 2, "#86603c"));
        // Panelling and beams.
        const back = -10.5;
        for (let i = 0; i < 15; i++)
            B(
                1.86,
                3.1,
                0.18,
                -13.3 + i * 1.9,
                FLOOR + 1.55,
                back + 0.05 + (i % 2) * 0.03,
                i % 3 ? "#6d5236" : "#5d452e",
                i
            );
        B(30, 0.2, 0.42, 0, FLOOR + 3.18, back + 0.14, "#8a6844", 5);
        B(30, 0.34, 0.24, 0, FLOOR + 0.17, back + 0.14, "#4c3927", 6);
        // A bench along the wall.
        B(15, 0.16, 1.1, 3.2, FLOOR + 1.15, back + 0.95, "#8c6640", 7);
        for (let i = 0; i < 5; i++)
            B(0.18, 1.1, 0.9, -3.8 + i * 3.5, FLOOR + 0.55, back + 0.95, "#5a4128", i);
        // Chairs up on the tables: the cleaner has been, go home.
        const chair = (x: number, y: number, z: number, ry: number, seed: number) => {
            const c: BufferGeometry[] = [];
            const b = (w: number, h: number, d: number, px2: number, py: number, pz: number, rx = 0) =>
                c.push(put(uv(new BoxGeometry(w, h, d), 2, seed, "#7d5835"), px2, py, pz, rx, 0, 0));
            b(1, 0.09, 0.95, 0, 0.05, 0);
            for (const sx of [-1, 1])
                for (const sz of [-1, 1]) b(0.09, 1.05, 0.09, sx * 0.4, 0.6, sz * 0.38);
            b(0.8, 0.05, 0.05, 0, 0.7, 0.38);
            b(0.94, 1.15, 0.07, 0, -0.5, -0.5, 0.12);
            solid.push(put(merge(c), x, y, z, 0, ry, 0));
        };
        const stack = (x: number, z: number, ry: number, seed: number) => {
            const g: BufferGeometry[] = [];
            g.push(put(uv(new BoxGeometry(3.4, 0.14, 2.3), 3, seed, "#80593a"), 0, 0, 0));
            for (const sx of [-1, 1])
                for (const sz of [-1, 1])
                    g.push(
                        put(
                            uv(new BoxGeometry(0.17, 1.9, 0.17), 3, seed, "#5e4129"),
                            sx * 1.45,
                            -1,
                            sz * 0.9
                        )
                    );
            solid.push(put(merge(g), x, FLOOR + 2, z, 0, ry, 0));
            const c = Math.cos(ry),
                s = Math.sin(ry);
            chair(x + -0.85 * c, FLOOR + 2.1, z + 0.85 * s, ry + 0.12, seed);
            chair(x + 0.85 * c, FLOOR + 2.1, z - 0.85 * s, ry - 0.3 + Math.PI, seed + 1);
        };
        stack(-8.8, -5.4, 0.42, 1);
        stack(9.3, -4.2, -0.5, 3);
        stack(4.6, -8, 0.06, 6);
        const timber = new Mesh(merge(solid), old);
        timber.castShadow = timber.receiveShadow = true;
        room.add(timber);

        const boards = new Mesh(
            new PlaneGeometry(34, 26).rotateX(-Math.PI / 2),
            new MeshStandardMaterial({ ...pt, color: "#8b7258" })
        );
        {
            const u = boards.geometry.getAttribute("uv");
            for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i) * 7, u.getX(i) * 9);
        }
        boards.position.set(0, FLOOR, 0);
        boards.receiveShadow = true;
        room.add(boards);

        const plaster = new Slab(256, 256);
        plaster.each((x, y, i) => {
            const n = fbm(x / 34, y / 34),
                f = noise(x / 5, y / 5),
                v = 0.78 + n * 0.3 + f * 0.04;
            plaster.rgb[i * 3] = 0.42 * v;
            plaster.rgb[i * 3 + 1] = 0.45 * v;
            plaster.rgb[i * 3 + 2] = 0.34 * v;
            plaster.h[i] = n * 2 + f * 0.7;
            plaster.rough[i] = 0.95;
        });
        const lime = new MeshStandardMaterial({ ...plaster.bake(1.1, true) });
        const wallG = (w: number, h: number, x: number, y: number, z: number, ry: number) => {
            const g = new PlaneGeometry(w, h),
                u = g.getAttribute("uv");
            for (let i = 0; i < u.count; i++) u.setXY(i, (u.getX(i) * w) / 9, (u.getY(i) * h) / 9);
            return put(g, x, y, z, 0, ry, 0);
        };
        const walls = new Mesh(
            merge([
                wallG(32, 18, 0, 6.3, back, 0),
                wallG(26, 18, -14.4, 6.3, 0, Math.PI / 2),
                wallG(26, 18, 14.4, 6.3, 0, -Math.PI / 2)
            ]),
            lime
        );
        walls.receiveShadow = true;
        room.add(walls);

        // Tiled stove, still a little warm.
        const tile = new Slab(128, 128);
        tile.each((x, y, i) => {
            const u = x / 64 - 1,
                v = y / 64 - 1,
                e = Math.max(Math.abs(u), Math.abs(v)),
                R = Math.hypot(u, v),
                bowl = R < 0.72 ? Math.sqrt(1 - (R / 0.72) ** 2) : 0;
            const n = fbm(x / 22, y / 22);
            const joint = smooth(0.9, 0.97, e);
            tile.rgb[i * 3] = mix(0.13 + n * 0.06 - bowl * 0.05, 0.12, joint);
            tile.rgb[i * 3 + 1] = mix(0.31 + n * 0.12 - bowl * 0.12, 0.11, joint);
            tile.rgb[i * 3 + 2] = mix(0.2 + n * 0.08 - bowl * 0.08, 0.09, joint);
            tile.h[i] = -bowl * 9 - joint * 5;
            tile.rough[i] = mix(0.16 + n * 0.12, 0.9, joint);
        });
        const oven: BufferGeometry[] = [];
        for (const [w, h, y] of [
            [4.2, 0.6, FLOOR + 0.3],
            [3.6, 3.6, FLOOR + 2.4],
            [4, 0.35, FLOOR + 4.35],
            [2.7, 2.7, FLOOR + 5.9],
            [3.05, 0.3, FLOOR + 7.35]
        ] as const)
            oven.push(put(boxUv(new BoxGeometry(w, h, w * 0.8), 0.9), -8.6, y, back + 1.7));
        const stove = new Mesh(
            merge(oven),
            new MeshStandardMaterial({ ...tile.bake(0.35, true), envMapIntensity: 1.6 })
        );
        stove.castShadow = stove.receiveShadow = true;
        room.add(stove);

        // Night outside.
        pane = new MeshBasicMaterial({
            map: picture(160, 192, g => {
                const sky = g.createLinearGradient(0, 0, 0, 192);
                sky.addColorStop(0, "#1d3a47");
                sky.addColorStop(1, "#7fa7a6");
                g.fillStyle = sky;
                g.fillRect(0, 0, 160, 192);
                g.fillStyle = "#f3edd2";
                g.beginPath();
                g.arc(112, 46, 15, 0, TAU);
                g.fill();
                g.fillStyle = "#17303a";
                g.beginPath();
                g.moveTo(0, 150);
                for (const [x, y] of [
                    [24, 112],
                    [40, 126],
                    [66, 78],
                    [90, 116],
                    [112, 100],
                    [160, 148],
                    [160, 192],
                    [0, 192]
                ] as const)
                    g.lineTo(x, y);
                g.fill();
                g.fillStyle = "#c9dbd6";
                g.fillRect(0, 172, 160, 20);
            })
        });
        const winX = 5.6,
            winY = 5.4;
        const night = new Mesh(new PlaneGeometry(2.5, 3), pane);
        night.position.set(winX, winY, back + 0.04);
        const cross: BufferGeometry[] = [];
        for (const [w, h, x, y] of [
            [2.9, 0.22, 0, 1.55],
            [3.1, 0.3, 0, -1.6],
            [0.22, 3.2, -1.3, 0],
            [0.22, 3.2, 1.3, 0],
            [0.12, 3, 0, 0],
            [2.5, 0.12, 0, 0.45]
        ] as const)
            cross.push(
                put(uv(new BoxGeometry(w, h, 0.26), 3, 2, "#7a5c3d"), winX + x, winY + y, back + 0.14)
            );
        const sash = new Mesh(merge(cross), old);
        sash.castShadow = true;
        room.add(night, sash);

        // The clock stopped at five to twelve. It moves one tick per funeral.
        const kx = -2.6,
            ky = 3.7,
            dial = new Mesh(
                new CircleGeometry(0.72, 40),
                new MeshStandardMaterial({
                    map: picture(256, 256, g => {
                        g.fillStyle = "#d9cba6";
                        g.fillRect(0, 0, 256, 256);
                        g.translate(128, 128);
                        g.fillStyle = "#2a1c10";
                        for (let i = 0; i < 12; i++) {
                            g.save();
                            g.rotate((i / 12) * TAU);
                            g.fillRect(-4, -112, 8, i % 3 ? 16 : 30);
                            g.restore();
                        }
                    }),
                    roughness: 0.5
                })
            );
        dial.position.set(kx, ky, back + 0.45);
        const kit: BufferGeometry[] = [
            put(uv(new BoxGeometry(1.9, 2, 0.4), 2, 3, "#5f4026"), kx, ky, back + 0.2),
            put(uv(new BoxGeometry(1.3, 2.3, 0.34), 2, 5, "#5f4026"), kx, ky - 2, back + 0.18),
            put(
                uv(new CylinderGeometry(1.25, 1.25, 0.46, 3), 2, 5, "#6e4b2d"),
                kx,
                ky + 1.35,
                back + 0.2,
                Math.PI / 2,
                Math.PI,
                0,
                undefined,
                1,
                1,
                0.55
            )
        ];
        const caseMesh = new Mesh(merge(kit), old);
        caseMesh.castShadow = caseMesh.receiveShadow = true;
        const ink = new MeshStandardMaterial({ color: "#1c120a", roughness: 0.5 });
        const hour = new Mesh(new BoxGeometry(0.09, 0.42, 0.02).translate(0, 0.17, 0), ink);
        hour.position.set(kx, ky, back + 0.47);
        hour.rotation.z = TAU * 0.007;
        minute = new Mesh(new BoxGeometry(0.06, 0.6, 0.02).translate(0, 0.26, 0), ink);
        minute.position.set(kx, ky, back + 0.49);
        pendulum = new Mesh(
            merge([
                put(new BoxGeometry(0.05, 1.5, 0.03), 0, -0.75, 0),
                put(cyl(0.24, 0.24, 0.05, 24), 0, -1.5, 0, Math.PI / 2, 0, 0)
            ]),
            brass
        );
        pendulum.position.set(kx, ky - 1, back + 0.4);
        room.add(dial, caseMesh, hour, minute, pendulum);

        // A few bottles that outlived closing time.
        const bottles: BufferGeometry[] = [],
            r = rng(8);
        for (let i = 0; i < 9; i++) {
            const h = 0.8 + r() * 0.5,
                w = 0.17 + r() * 0.07;
            bottles.push(
                put(
                    paint(
                        lathe(
                            [
                                [0, 0],
                                [w, 0],
                                [w, h * 0.6],
                                [w * 0.36, h * 0.78],
                                [w * 0.32, h],
                                [0, h]
                            ],
                            12
                        ),
                        ["#2c4a2a", "#4a2a10", "#7c8a78", "#1d2c22"][Math.floor(r() * 4)]!
                    ),
                    0.4 + i * 0.52 + r() * 0.12,
                    FLOOR + 3.28,
                    back + 0.24
                )
            );
        }
        const shelf = new Mesh(
            merge(bottles),
            new MeshStandardMaterial({ vertexColors: true, roughness: 0.12, envMapIntensity: 2.2 })
        );
        shelf.castShadow = true;
        room.add(shelf);

        // ---- the lamp ----
        lamp = new Group();
        const hang = 9;
        lamp.position.y = LAMP + hang + (still ? 3.1 : 0);
        const L = new Group();
        L.scale.setScalar(0.88);
        L.position.y = -hang;
        shade = new MeshStandardMaterial({
            color: "#e9d3a0",
            roughness: 0.55,
            side: DoubleSide,
            emissive: "#ffffff",
            emissiveMap: (() => {
                const t = new Slab(64, 128);
                t.each((x, y, i) => {
                    // v runs along the lathe profile, bottom rim first.
                    const v = y / 127,
                        rib = 0.86 + 0.14 * Math.abs(Math.sin((x / 64) * Math.PI * 4)),
                        hot = smooth(1, 0.12, v) * rib * (0.9 + fbm(x / 9, y / 9) * 0.2);
                    t.rgb[i * 3] = hot;
                    t.rgb[i * 3 + 1] = hot ** 1.55 * 0.66;
                    t.rgb[i * 3 + 2] = hot ** 2.6 * 0.34;
                });
                return t.bake(1, true).map;
            })()
        });
        shade.emissiveMap!.repeat.set(4, 1);
        const cone = lathe(
            [
                [1.52, 0],
                [1.42, 0.26],
                [1.05, 0.72],
                [0.5, 1.12],
                [0.3, 1.2]
            ],
            48
        );
        const hood = new Mesh(cone, shade);
        const fit = new Mesh(
            merge([
                put(cyl(0.2, 0.32, 0.3, 24), 0, 1.3, 0),
                put(cyl(0.09, 0.16, 0.24, 16), 0, 1.55, 0),
                put(new TorusGeometry(1.52, 0.035, 8, 56), 0, 0, 0, Math.PI / 2, 0, 0),
                put(cyl(0.03, 0.03, hang - 1.6, 8), 0, 1.6 + (hang - 1.6) / 2, 0)
            ]),
            brass
        );
        bulb = new MeshBasicMaterial({ color: "#ffd9a0" });
        const globe = new Mesh(new SphereGeometry(0.27, 20, 14), bulb);
        globe.position.y = 0.42;
        spot = new SpotLight("#ffc78c", 0, 0, 1.04, 0.42, 2);
        spot.position.y = 0.5;
        spot.castShadow = true;
        spot.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
        spot.shadow.camera.near = 0.35;
        spot.shadow.camera.far = 24;
        spot.shadow.bias = -0.0006;
        spot.shadow.normalBias = 0.03;
        spot.shadow.radius = 5;
        spot.target.position.set(0, -6, 0);
        L.add(hood, fit, globe, spot, spot.target);
        hoods = [hood, fit, globe];
        // Smoke hanging in the cone of light.
        haze = new ShaderMaterial({
            transparent: true,
            depthWrite: false,
            side: BackSide,
            blending: AdditiveBlending,
            uniforms: { t: { value: 0 }, k: { value: 1 } },
            vertexShader: `varying vec3 w;varying vec3 n;varying float v;void main(){v=uv.y;vec4 m=modelMatrix*vec4(position,1.);w=m.xyz;n=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*m;}`,
            fragmentShader: `varying vec3 w;varying vec3 n;varying float v;uniform float t,k;
float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float q(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){vec3 d=normalize(w-cameraPosition);float f=pow(abs(dot(d,normalize(n))),1.7);
float s=q(vec2(w.x*.55+t*.06,w.y*.8-t*.12))*.65+q(vec2(w.x*1.4-t*.05,w.y*1.7-t*.2))*.35;
float a=f*pow(v,1.6)*smoothstep(1.,.86,v)*smoothstep(.25,.85,s)*k;
gl_FragColor=vec4(vec3(1.,.62,.3)*a*.16,1.);}`
        });
        if (!low) {
            const cloud = new Mesh(new CylinderGeometry(1.3, 5.6, 5.4, 40, 1, true), haze);
            cloud.position.y = -2.6;
            cloud.frustumCulled = false;
            L.add(cloud);
        }
        lamp.add(L);
        room.add(lamp);
        scene.add(room);

        bounce = new PointLight("#e0935a", 0, 30, 1.5);
        bounce.position.set(0, 2.2, 0);
        moon = new DirectionalLight("#7fb0bd", 0.35);
        moon.position.set(6, 7, -11);
        hemi = new HemisphereLight("#6f8069", "#4a2a14", 0.5);
        const fill = new DirectionalLight("#c98a5c", 0.5);
        fill.position.set(-2, 5, 12);
        scene.add(bounce, moon, hemi, fill);

        frame = new Framer(ctx, (p, c, f) => {
            // Standing up straight at zero, eyes almost at table height when it gets serious.
            const k = clamp(c / 15);
            f.fov = 38;
            f.elev = mix(mix(38, 33, k), mix(48, 40, k), p);
            f.halfW = mix(9.2, 6.85, p);
            fog.near = f.halfW / Math.tan(0.33) / Math.max(0.5, stage.camera.aspect) + 4;
            fog.far = fog.near + 26;
            f.halfH = mix(6.2, 7, p);
            f.y = mix(mix(1.15, 0.3, k), mix(0.8, 0.2, k), p);
            f.z = mix(0.1, 0.4, p);
        });
        minute.rotation.z = TAU / 12;
    };

    return {
        name: "stube-spindel",
        dim: k => void (dimmed = k),
        init: build,
        sync(v, ctx) {
            ctx.shared.world = { name: "spindel", count: () => shown };
            const c = v.phase === "playing" ? v.total : 0;
            shown = c;
            apply(ctx, c);
            power = v.phase === "lobby" ? 0.5 : 1;
            dark = 0;
            focus = v.phase === "over" ? 1 : 0;
            lean(ctx, v.phase === "over" ? v.winner : v.turn, focus ? 0.3 : 0.055);
            swing.still();
            dimmed = 1;
            if (!o.framed) frame.cut(c);
        },
        on: {
            joined: (_, ctx) => placeStools(ctx),
            left: (_, ctx) => placeStools(ctx),
            async started(_, ctx) {
                focus = 0;
                lean(ctx, null, 0);
                if (shown) apply(ctx, 0);
                // Somebody finds the switch.
                await ctx.clock.tween(160, k => (power = mix(0.5, 0.04, k)));
                await ctx.clock.wait(160);
                swing.kick(0.5, -0.3);
                await ctx.clock.tween(420, k => (power = k), ease.out);
            },
            turn(e, ctx) {
                lean(ctx, e.id, 0.055, 0.3);
            },
            async settled(e, ctx) {
                if (!e.counted) {
                    // Free: the screw gives a shrug and stays.
                    const c = shown;
                    return ctx.clock.tween(260, k => apply(ctx, c + Math.sin(k * Math.PI) * 0.16));
                }
                if (e.bust) {
                    await crank(ctx, 15, 160 + (15 - Math.min(15, shown)) * 40, ease.in);
                    await crank(ctx, DEAD, 150, ease.in);
                    jolt(ctx, 1);
                    return;
                }
                await crank(
                    ctx,
                    e.total,
                    240 + (e.total - e.before) * 34 + smooth(9, 15, e.total) * 260,
                    nudge(e.total - e.before)
                );
                jitter.kick(0.5 + e.total * 0.08, 0.4);
            },
            async died(e, ctx) {
                // Lamp meets table. Lights out, the screw lets go, somebody finds the switch again.
                jolt(ctx, 0.4);
                const p0 = power;
                clockTurn++;
                pendulum.userData.swing = 1;
                await ctx.clock.tween(calm ? 260 : 70, k => ((power = mix(p0, 0.012, k)), (dark = k)));
                lean(ctx, e.id, 0.1);
                await ctx.clock.wait(430);
                await crank(ctx, 0, 820, ease.in);
                if (!calm) ctx.rig.shake(0.4);
                jitter.kick(3, 2);
                lean(ctx, null, 0);
                await ctx.clock.wait(170);
                if (!calm) {
                    await ctx.clock.tween(90, k => (power = k * 0.55));
                    await ctx.clock.tween(150, k => (power = mix(0.55, 0.08, k)));
                }
                await ctx.clock.tween(480, k => ((power = mix(0.08, 1, k)), (dark = 1 - k)), ease.out);
            },
            async owed(e, ctx) {
                const from = shown || e.from;
                shown = from;
                // Lean into it, then let the whole table whirl down.
                await crank(ctx, from + 0.3, 170, ease.out);
                swing.kick(0.3, 0.2);
                await crank(ctx, 0, 560 + from * 52, x =>
                    x < 0.86 ? (x / 0.86) ** 2.1 : 1 - Math.sin(((x - 0.86) / 0.14) * Math.PI) * 0.035
                );
                if (!calm) ctx.rig.shake(0.28);
                jitter.kick(2.4, 1.8);
            },
            over(e, ctx) {
                lean(ctx, e.winner, 0.3, 0.2);
                if (!o.framed) frame.go(0, 900);
                void ctx.clock.tween(900, k => (focus = k));
                // On a slow machine the reset can already be queued: the winner still gets a moment.
                return ctx.clock.wait(1600);
            },
            reset(_, ctx) {
                focus = 0;
                power = 0.5;
                apply(ctx, 0);
                lean(ctx, null, 0);
                if (!o.framed) frame.go(0, 700);
            }
        },
        update(dt, t, ctx) {
            // The loop already runs while the workshop is still painting textures.
            if (!frame) return;
            if (!o.framed) frame.watch(shown);
            if (seatCount !== ctx.view().players.length) placeStools(ctx);
            swing.step(dt);
            jitter.step(dt);
            const heat = smooth(9, 15.4, shown),
                rise = still ? 0 : riseAt(shown),
                h = Math.max(1.2, LAMP + (still ? 3.6 : 0.5) - rise);
            // Mains hum: the bulb gets nervous near the end, never a flash.
            const hum = calm
                ? 1
                : 1 - heat * 0.1 * noise(t * 7, 3) + (heat > 0.6 ? 0.03 * Math.sin(t * 31) : 0);
            const p = power * hum * dimmed;
            if (ember) {
                ember.uniforms["t"]!.value = calm ? 0 : t;
                ember.uniforms["power"]!.value = mix(1, 0.25, dark) * (0.75 + 0.25 * power);
            }
            // Seen from above, the shade would hang in front of whoever sits opposite. The light stays.
            if (still) {
                const c = ctx.stage.camera.position;
                hoods.forEach(m => (m.visible = c.y < Math.hypot(c.x, c.z) * 1.15));
            }
            lamp.rotation.z = swing.x + Math.sin(t * 0.7) * 0.006;
            lamp.rotation.x = -swing.z + Math.cos(t * 0.53) * 0.005;
            // The eye adapts, so closer is hotter but not white.
            spot.intensity = 235 * Math.pow(h / 6.6, 0.95) * p * mix(1, 1.5, focus);
            spot.angle = mix(still ? 0.78 : 1.04, 0.36, focus);
            bounce.intensity = mix(26, 34, heat) * p * (1 - focus * 0.6);
            shade.emissiveIntensity = mix(1.05, 2.1, heat) * p + 0.004;
            bulb.color.setRGB(9 * p + 0.5 * dark, 5.4 * p + 0.12 * dark, 2.2 * p + 0.01);
            haze.uniforms.k.value = p * mix(1, 1.5, heat) * (1 - focus);
            haze.uniforms.t.value = scorch.uniforms.t.value = t;
            scorch.uniforms.k.value = still ? 0 : smooth(9.5, 15.2, shown);
            moon.intensity = mix(0.7, 1.9, dark);
            hemi.intensity = mix(1.7, 1.1, dark) * (1 - focus * 0.5);
            const q = calm ? 0 : heat * heat;
            glass.rotation.x = jitter.x * 0.02 + Math.sin(t * 53) * 0.045 * q;
            glass.rotation.z = jitter.z * 0.02 + Math.sin(t * 61 + 1) * 0.045 * q;
            minute.rotation.z +=
                (TAU / 12 - (clockTurn * TAU) / 60 - minute.rotation.z) * Math.min(1, dt * 9);
            const ps = (pendulum.userData.swing =
                (pendulum.userData.swing ?? 0) * Math.exp(-dt * 0.55));
            pendulum.rotation.z = Math.sin(t * 4.2) * 0.3 * ps;
        }
    };

    function jolt(ctx: Ctx, k: number) {
        if (!calm) ctx.rig.shake(0.55 * k);
        swing.kick((noise(ctx.clock.t * 9, 1) - 0.5) * 1.3 * k, 0.55 * k);
        jitter.kick(5 * k, 4 * k);
    }
}
