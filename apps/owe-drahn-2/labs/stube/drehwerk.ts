/**
 * Take b, "Drehwerk". The table is one precise machine you would like to own: enamel dial, blued steel, brass, a
 * crank that winds it up. Each count clicks the ratchet round and pushes up one more pin, so the count stands
 * around the table as a fence. Owe drahn lifts the pawl and the whole thing whirrs back down.
 */
import { fonts } from "./google.ts";
import { ToneMappingMode } from "postprocessing";
import {
    BoxGeometry,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DirectionalLight,
    DoubleSide,
    ExtrudeGeometry,
    Fog,
    Group,
    HemisphereLight,
    InstancedMesh,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    PointLight,
    RingGeometry,
    Shape,
    SphereGeometry,
    TorusGeometry,
    TubeGeometry,
    Curve,
    Vector3,
    type BufferGeometry
} from "three";
import type { Act, Ctx } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import {
    calm,
    clamp,
    cyl,
    fbm,
    Framer,
    lathe,
    M4,
    merge,
    mix,
    noise,
    picture,
    planar,
    put,
    reflections,
    rng,
    Slab,
    smooth,
    Swing,
    TAU
} from "../../src/places/kit.ts";

const STEP = (20 * Math.PI) / 180,
    /** Angle of the zero: front left, then clockwise past the back to 15 at the front right. */
    ZERO = Math.PI / 2 + (30 * Math.PI) / 180,
    TEETH = 54,
    R_DIAL = 4.55,
    R_PIN = 5.3,
    CREAM = "#efe6d0",
    RED = "#a81b12",
    GREEN = "#4f7059";
const angleOf = (n: number) => ZERO + n * STEP;

function enamel(px: number) {
    const s = new Slab(px, px),
        U = px / (R_DIAL * 2),
        C = px / 2,
        r = rng(3);
    s.each((x, y, i) => {
        const n = fbm(x / U, y / U),
            f = noise(x / 5, y / 5);
        s.rgb[i * 3] = 0.945 + (n - 0.5) * 0.03;
        s.rgb[i * 3 + 1] = 0.905 + (n - 0.5) * 0.04;
        s.rgb[i * 3 + 2] = 0.81 + (n - 0.5) * 0.06;
        s.h[i] = n * 2.2 + f * 0.12;
        const R = Math.hypot(x - C, y - C) / U;
        s.scale(i, mix(1, 0.6, Math.max(smooth(4.34, 4.56, R), smooth(3.36, 3.24, R)) ** 1.5));
        s.rough[i] = 0.12 + n * 0.12;
    });
    const arc = (g: CanvasRenderingContext2D, r0: number, r1: number, a: number, b: number) => {
        g.beginPath();
        g.arc(C, C, r1 * U, a, b);
        g.arc(C, C, r0 * U, b, a, true);
        g.fill();
    };
    // Vitreous paint sits a hair above the ground coat.
    const print = (hex: [number, number, number], draw: (g: CanvasRenderingContext2D) => void) =>
        s.stamp(draw, 0, (k, i) => (s.tint(i, ...hex, k), (s.h[i]! += k * 0.7)));
    print([0.66, 0.1, 0.07], g => {
        arc(g, 3.3, 4.5, angleOf(9.5), angleOf(15.5));
    });
    print([0.09, 0.085, 0.08], g => {
        g.lineCap = "butt";
        for (let n = 0; n <= 75; n++) {
            const big = n % 5 === 0,
                a = angleOf(n / 5);
            if (n > 48) continue;
            g.lineWidth = (big ? 0.075 : 0.028) * U;
            g.beginPath();
            g.moveTo(
                C + Math.cos(a) * (big ? 4.14 : 4.3) * U,
                C + Math.sin(a) * (big ? 4.14 : 4.3) * U
            );
            g.lineTo(C + Math.cos(a) * 4.45 * U, C + Math.sin(a) * 4.45 * U);
            g.stroke();
        }
        arc(g, 4.45, 4.48, angleOf(0) - 0.01, angleOf(9.5));
        type(g, 0, 9);
    });
    print([0.955, 0.925, 0.84], g => {
        for (let n = 10; n <= 15; n++) {
            const a = angleOf(n);
            g.lineWidth = 0.075 * U;
            g.lineCap = "butt";
            g.beginPath();
            g.moveTo(C + Math.cos(a) * 4.16 * U, C + Math.sin(a) * 4.16 * U);
            g.lineTo(C + Math.cos(a) * 4.45 * U, C + Math.sin(a) * 4.45 * U);
            g.stroke();
        }
        type(g, 10, 15);
    });
    function type(g: CanvasRenderingContext2D, a: number, b: number) {
        g.textAlign = "center";
        g.textBaseline = "alphabetic";
        g.font = `600 ${1.02 * U}px 'Barlow Condensed', 'Arial Narrow', sans-serif`;
        // All upright for the player in front: this is a gauge, not a clock.
        for (let n = a; n <= b; n++)
            g.fillText(
                String(n),
                C + Math.cos(angleOf(n)) * 3.72 * U,
                C + (Math.sin(angleOf(n)) * 3.72 + 0.36) * U
            );
    }
    // Honest chips near the edge, down to the iron.
    s.stamp(
        g => {
            for (let i = 0; i < 9; i++) {
                const a = r() * TAU,
                    R = r() < 0.7 ? 4.5 : 3.32,
                    q = 0.03 + r() * 0.07;
                g.beginPath();
                for (let k = 0; k < 9; k++) {
                    const b = (k / 9) * TAU,
                        d = q * (0.6 + r() * 0.8);
                    g.lineTo(
                        C + (Math.cos(a) * R + Math.cos(b) * d) * U,
                        C + (Math.sin(a) * R + Math.sin(b) * d) * U
                    );
                }
                g.fill();
            }
        },
        1,
        (k, i, raw) => (
            s.tint(i, 0.12, 0.1, 0.09, raw),
            (s.h[i]! -= k * 5),
            (s.rough[i] = mix(s.rough[i]!, 0.8, raw))
        )
    );
    return s.bake(px / 1500);
}

/** Blued steel straight off the lathe: every groove leans its own way, so the light smears into one long streak. */
function turned(px: number) {
    const s = new Slab(px, px),
        U = px / 6.6,
        C = px / 2;
    return s
        .each((x, y, i) => {
            const u = (x - C) / U,
                v = (y - C) / U,
                R = Math.hypot(u, v),
                groove = noise(R * 62, 5) * 0.6 + noise(R * 21, 9) * 0.4,
                n = fbm(u * 1.1 + 7, v * 1.1),
                a = Math.atan2(v, u),
                edge = smooth(2.75, 3.2, R),
                wear = smooth(0.5, 0.75, fbm(Math.cos(a) * 2 + R, Math.sin(a) * 2 + 30)) * 0.5;
            const k = (0.8 + groove * 0.34) * mix(1, 0.4, edge);
            s.rgb[i * 3] = (0.13 + wear * 0.06 + n * 0.05) * k;
            s.rgb[i * 3 + 1] = (0.19 + wear * 0.05 + n * 0.03) * k;
            s.rgb[i * 3 + 2] = (0.3 + n * 0.02) * k;
            s.h[i] = groove * 2.6;
            s.rough[i] = 0.36 + groove * 0.08 + n * 0.12;
        })
        .bake(px / 1500);
}

class Coil extends Curve<Vector3> {
    constructor() {
        super();
    }
    override getPoint(t: number, o = new Vector3()) {
        const a = t * TAU * 6;
        return o.set(Math.cos(a) * 0.42, t * 2.1, Math.sin(a) * 0.42);
    }
}

export function drehwerk(o: { seatY?: number } = {}): Act {
    const seatY = o.seatY ?? -0.8;
    let body: Group, wheel: Group, crankG: Group, pawl: Group, rider: Group, spring: Mesh;
    let pins: InstancedMesh,
        caps: InstancedMesh,
        hot: InstancedMesh,
        cups: InstancedMesh,
        ones: Mesh,
        tens: Mesh;
    let sun: DirectionalLight,
        sky: HemisphereLight,
        ember: PointLight,
        slit: MeshBasicMaterial,
        lit: MeshStandardMaterial;
    let frame: Framer,
        seatCount = -1;
    let shown = 0,
        read = 0,
        spin = 0,
        stress = 0,
        cloud = 0,
        riderA = Math.PI / 2,
        riderTo = Math.PI / 2,
        sprung = 0,
        burst = 0;
    const up = new Float32Array(16),
        want = new Float32Array(16),
        vel = new Float32Array(16);
    const needle = new Swing(420, 9);

    /** Needle position and counter reading are separate: past the end stop the counter keeps telling the truth. */
    const apply = (c: number, num = c) => {
        spin += (c - shown) * 1.0;
        shown = c;
        read = num;
        for (let i = 1; i < 16; i++) want[i] = c >= i - 0.35 ? 1 : 0;
    };
    const turnTo = (ctx: Ctx, to: number, ms: number, e = ease.inOut, num = to) => {
        const a = shown,
            b = read;
        frame.go(Math.min(15, to), ms * 1.2);
        return ctx.clock.tween(ms, k => apply(mix(a, to, k), mix(b, num, k)), e);
    };
    /** One click per count, each a hair harder than the last. */
    const click = async (ctx: Ctx, to: number, num: number) => {
        const n0 = Math.round(shown);
        for (let n = n0 + 1; n <= to; n++) {
            const ms = Math.min(105, 330 / Math.max(1, to - n0)) + smooth(9, 15, n) * 85;
            pawl.userData.kick = 1;
            await turnTo(ctx, n, ms, ease.back, n === to ? num : n);
            needle.kick(0.35 + n * 0.05, 0);
        }
    };
    const riderGo = (ctx: Ctx, id: string | null) => {
        if (!id) return;
        const a = ctx.seat(id).angle;
        riderTo = riderA + ((((a - riderA + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
    };
    const placeCups = (ctx: Ctx) => {
        const ps = ctx.view().players;
        seatCount = ps.length;
        for (let i = 0; i < 8; i++) {
            if (ps[i]) {
                const p = ctx.seat(ps[i]!.id).pos;
                M4.makeTranslation(p.x, seatY, p.z);
            } else M4.makeScale(0, 0, 0);
            cups.setMatrixAt(i, M4);
        }
        cups.instanceMatrix.needsUpdate = true;
    };

    const build = async (ctx: Ctx) => {
        const { stage } = ctx,
            { scene } = stage,
            low = stage.quality === "low",
            px = low ? 1024 : 2048;
        await fonts("family=Barlow+Condensed:wght@600", ["600 40px 'Barlow Condensed'"]);
        stage.tone.mode = ToneMappingMode.NEUTRAL;
        stage.bloom.intensity = 0.35;
        stage.bloom.luminanceMaterial.threshold = 1.3;
        stage.vignette.darkness = 0.34;
        scene.background = new Color("#8f8a80");
        const fog = (scene.fog = new Fog("#8f8a80", 24, 60));
        scene.environment = reflections(ctx, s => {
            s.background = new Color("#6f6a5e");
            const pane = (
                w: number,
                h: number,
                x: number,
                y: number,
                z: number,
                c: string,
                k: number
            ) => {
                const m = new Mesh(
                    new PlaneGeometry(w, h),
                    new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k), side: DoubleSide })
                );
                m.position.set(x, y, z);
                m.lookAt(0, 0, 0);
                s.add(m);
            };
            // A tall workshop window in six panes, a pale ceiling, a dark bench.
            for (let i = 0; i < 3; i++)
                for (let j = 0; j < 2; j++)
                    pane(2.3, 2.6, -7, 4 + j * 2.9, -5.2 + i * 2.6, "#eaf3ff", 9);
            pane(16, 16, 0, 11, 0, "#e6dcc6", 1.25);
            pane(18, 18, 0, -6, 0, "#4b443a", 0.6);
            pane(3, 5, 9, 3, 5, "#ffe2b8", 1.3);
        });
        scene.environmentIntensity = 0.85;

        const brass = new MeshStandardMaterial({ color: "#e0b660", metalness: 1, roughness: 0.3 }),
            steel = new MeshStandardMaterial({ color: "#2b3648", metalness: 1, roughness: 0.25 }),
            hammer = new Slab(256, 256);
        hammer.each((x, y, i) => {
            const n = noise(x / 9.14, y / 9.14),
                m = noise(x / 5.3 + 40, y / 5.3);
            hammer.rgb.fill(1, i * 3, i * 3 + 3);
            hammer.h[i] = Math.abs(n - 0.5) * 9 + m * 1.6;
            hammer.rough[i] = 0.34 + m * 0.1;
        });
        const paint = new MeshStandardMaterial({
            ...hammer.bake(0.2, true),
            color: GREEN,
            metalness: 0.15
        });

        body = new Group();
        // ---- castings ----
        const cast = lathe(
            [
                [4.98, -0.3],
                [4.98, 0.1],
                [5.03, 0.15],
                [5.58, 0.15],
                [5.68, 0.07],
                [5.72, -0.6],
                [5.84, -0.8],
                [6.98, -0.8],
                [7.12, -0.9],
                [7.18, -1.1],
                [7.1, -1.9],
                [7.3, -2.05],
                [7.36, -2.4]
            ],
            low ? 72 : 128
        );
        const u = cast.getAttribute("uv");
        for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 22, u.getY(i) * 5);
        const housing = new Mesh(cast, paint);
        housing.castShadow = housing.receiveShadow = true;
        body.add(housing);

        const dial = new Mesh(
            planar(new RingGeometry(3.24, R_DIAL, 128, 1).rotateX(-Math.PI / 2), R_DIAL),
            new MeshStandardMaterial({ ...enamel(px), roughness: 1, envMapIntensity: 0.9 })
        );
        dial.receiveShadow = true;
        const pit = new Mesh(
            planar(new CircleGeometry(3.2, 96).rotateX(-Math.PI / 2), 3.3),
            new MeshStandardMaterial({ ...turned(px / 2), metalness: 0.92, envMapIntensity: 1.5 })
        );
        pit.receiveShadow = true;
        body.add(dial, pit);
        slit = new MeshBasicMaterial({ color: "#000" });
        const gap = new Mesh(new RingGeometry(3.19, 3.25, 96).rotateX(-Math.PI / 2), slit);
        gap.position.y = 0.002;
        body.add(gap);

        // Fixed brass: rings, screws, counter bezel, crank post, stops.
        const fixed: BufferGeometry[] = [
            put(new TorusGeometry(3.27, 0.045, 8, 120), 0, 0.02, 0, Math.PI / 2),
            put(new TorusGeometry(R_DIAL, 0.05, 8, 120), 0, 0.02, 0, Math.PI / 2),
            put(new TorusGeometry(7.14, 0.05, 8, 120), 0, -1.02, 0, Math.PI / 2)
        ];
        for (let i = 0; i < 12; i++) {
            const a = ((i + 0.5) / 12) * TAU;
            fixed.push(
                put(
                    new SphereGeometry(0.13, 12, 6, 0, TAU, 0, Math.PI / 2),
                    Math.cos(a) * 7.12,
                    -1.5,
                    Math.sin(a) * 7.12,
                    0,
                    -a,
                    -Math.PI / 2
                )
            );
        }
        const cz = 3.98,
            hw = 0.93;
        fixed.push(
            put(new BoxGeometry(0.12, 0.34, 1.5), -hw - 0.05, 0.1, cz),
            put(new BoxGeometry(0.12, 0.34, 1.5), hw + 0.05, 0.1, cz),
            put(new BoxGeometry(2.08, 0.32, 0.3), 0, 0.1, cz - 0.62),
            put(new BoxGeometry(2.08, 0.32, 0.3), 0, 0.1, cz + 0.62),
            put(new BoxGeometry(0.035, 0.3, 1.4), 0, 0.12, cz)
        );
        const post = angleOf(15) - (17 * Math.PI) / 180 + 0,
            cxp = Math.cos(post) * 5.32,
            czp = Math.sin(post) * 5.32;
        fixed.push(
            put(cyl(0.46, 0.5, 0.14, 32), cxp, 0.2, czp),
            put(cyl(0.12, 0.12, 0.4, 16), cxp, 0.4, czp)
        );
        const trim = new Mesh(merge(fixed), brass);
        trim.castShadow = trim.receiveShadow = true;
        body.add(trim);

        // ---- the counter: two number drums under a slot ----
        const digits = picture(1280, 160, g => {
            g.fillStyle = "#16181a";
            g.fillRect(0, 0, 1280, 160);
            g.fillStyle = "#f4ecd8";
            g.font = "600 158px 'Barlow Condensed', sans-serif";
            g.textAlign = "center";
            for (let i = 0; i < 10; i++) {
                g.save();
                // Around the drum runs along u, so each figure is laid on its side.
                g.translate(64 + i * 128, 80);
                g.rotate(Math.PI / 2);
                g.scale(1.25, 0.98);
                g.fillText(String(i), 0, 54);
                g.restore();
            }
        });
        const roll = new MeshStandardMaterial({ map: digits, roughness: 0.42 });
        const DR = 1.36,
            drumG = new CylinderGeometry(DR, DR, 0.88, 60, 1, true).rotateZ(Math.PI / 2);
        ones = new Mesh(drumG, roll);
        tens = new Mesh(drumG, roll);
        ones.position.set(0.455, -1.06, cz);
        tens.position.set(-0.455, -1.06, cz);
        ones.receiveShadow = tens.receiveShadow = true;
        body.add(ones, tens);
        const well = new Mesh(
            new PlaneGeometry(1.98, 1.44).rotateX(-Math.PI / 2),
            new MeshBasicMaterial({ color: "#050505" })
        );
        well.position.set(0, 0.004, cz);
        body.add(well);

        // ---- the wheel: ratchet ring and needle ----
        wheel = new Group();
        const cog = new Shape();
        for (let i = 0; i < TEETH; i++) {
            const a = (i / TEETH) * TAU,
                b = ((i + 0.82) / TEETH) * TAU;
            const f = i ? "lineTo" : "moveTo";
            cog[f](Math.cos(a) * 4.83, Math.sin(a) * 4.83);
            cog.lineTo(Math.cos(b) * 4.97, Math.sin(b) * 4.97);
        }
        const bore = new Shape();
        bore.absarc(0, 0, 4.61, 0, TAU, true);
        cog.holes.push(bore);
        const ring = new ExtrudeGeometry(cog, {
            depth: 0.12,
            bevelEnabled: true,
            bevelSize: 0.012,
            bevelThickness: 0.015,
            bevelSegments: 1,
            curveSegments: 96
        })
            .rotateX(Math.PI / 2)
            .translate(0, 0.2, 0);
        const gear = new Mesh(ring, brass);
        gear.castShadow = gear.receiveShadow = true;
        // The needle points inwards. Built at angle 0, along +x.
        const arrow = new Shape();
        for (const [i, [x, y]] of (
            [
                [3.96, 0],
                [4.5, 0.33],
                [4.5, 0.12],
                [5.02, 0.17],
                [5.02, -0.17],
                [4.5, -0.12],
                [4.5, -0.33]
            ] as const
        ).entries())
            arrow[i ? "lineTo" : "moveTo"](x, y);
        const hand = new Mesh(
            new ExtrudeGeometry(arrow, {
                depth: 0.07,
                bevelEnabled: true,
                bevelSize: 0.02,
                bevelThickness: 0.02,
                bevelSegments: 1
            })
                .rotateX(Math.PI / 2)
                .translate(0, 0.33, 0),
            steel
        );
        hand.castShadow = true;
        wheel.add(gear, hand);
        body.add(wheel);

        // ---- crank ----
        crankG = new Group();
        crankG.position.set(cxp, 0.56, czp);
        const arm = new Mesh(
            merge([
                put(new BoxGeometry(0.98, 0.09, 0.2), 0.42, 0, 0),
                put(cyl(0.2, 0.2, 0.14, 20), 0, 0.01, 0),
                put(cyl(0.13, 0.13, 0.12, 16), 0.86, 0.02, 0)
            ]),
            brass
        );
        const knob = new Mesh(
            lathe(
                [
                    [0, 0.62],
                    [0.14, 0.6],
                    [0.2, 0.48],
                    [0.15, 0.24],
                    [0.11, 0.1],
                    [0.12, 0.04]
                ],
                24
            ),
            new MeshStandardMaterial({ color: "#7a1f18", roughness: 0.22, envMapIntensity: 1.2 })
        );
        knob.position.x = 0.86;
        arm.castShadow = knob.castShadow = true;
        crankG.add(arm, knob);
        body.add(crankG);

        // ---- pawl on the left ----
        pawl = new Group();
        const pa = ZERO - (17 * Math.PI) / 180;
        pawl.position.set(Math.cos(pa) * 5.3, 0.25, Math.sin(pa) * 5.3);
        const claw = new Shape();
        claw.moveTo(-0.16, -0.14);
        claw.lineTo(0.16, -0.12);
        claw.lineTo(0.86, 0.3);
        claw.lineTo(0.78, 0.4);
        claw.lineTo(0.1, 0.16);
        claw.lineTo(-0.16, 0.14);
        const cl = new Mesh(
            new ExtrudeGeometry(claw, {
                depth: 0.1,
                bevelEnabled: true,
                bevelSize: 0.02,
                bevelThickness: 0.02,
                bevelSegments: 1
            }).rotateX(-Math.PI / 2),
            steel
        );
        const pv = new Mesh(
            merge([
                put(cyl(0.12, 0.12, 0.26, 16), 0, 0.08, 0),
                put(cyl(0.2, 0.2, 0.05, 20), 0, 0.2, 0)
            ]),
            brass
        );
        cl.castShadow = true;
        pawl.add(cl, pv);
        body.add(pawl);

        // ---- fifteen pins ----
        pins = new InstancedMesh(cyl(0.13, 0.13, 1.1, 14).translate(0, -0.55, 0), brass, 15);
        const cap = lathe(
            [
                [0, 0.2],
                [0.13, 0.185],
                [0.23, 0.12],
                [0.25, 0.03],
                [0.22, -0.02],
                [0, -0.02]
            ],
            20
        );
        caps = new InstancedMesh(
            cap,
            new MeshStandardMaterial({ color: CREAM, roughness: 0.16, envMapIntensity: 1.1 }),
            9
        );
        // The last six are red glass and light up from inside once the zone is reached.
        lit = new MeshStandardMaterial({
            color: RED,
            emissive: "#ff1402",
            emissiveIntensity: 0,
            roughness: 0.12,
            envMapIntensity: 1.2
        });
        hot = new InstancedMesh(cap, lit, 6);
        pins.castShadow = caps.castShadow = hot.castShadow = true;
        pins.frustumCulled = caps.frustumCulled = hot.frustumCulled = false;
        body.add(pins, caps, hot);

        cups = new InstancedMesh(
            new TorusGeometry(0.58, 0.07, 10, 36).rotateX(Math.PI / 2).translate(0, 0.03, 0),
            brass,
            8
        );
        cups.receiveShadow = true;
        cups.frustumCulled = false;
        body.add(cups);

        // Whose turn: a little brass rider that runs round the rim and points at them.
        rider = new Group();
        const tri = new Shape();
        tri.moveTo(5.98, 0);
        tri.lineTo(5.6, 0.27);
        tri.lineTo(5.6, -0.27);
        const flag = new Mesh(
            new ExtrudeGeometry(tri, {
                depth: 0.12,
                bevelEnabled: true,
                bevelSize: 0.025,
                bevelThickness: 0.025,
                bevelSegments: 1
            })
                .rotateX(Math.PI / 2)
                .translate(0, 0.32, 0),
            new MeshStandardMaterial({ color: "#e8b21e", roughness: 0.2, envMapIntensity: 1.1 })
        );
        flag.castShadow = true;
        rider.add(flag);
        body.add(rider);

        // The spring that leaves the building with you.
        spring = new Mesh(
            new TubeGeometry(new Coil(), low ? 90 : 160, 0.05, 6),
            new MeshStandardMaterial({ color: "#aeb6bd", metalness: 1, roughness: 0.25 })
        );
        spring.castShadow = true;
        spring.visible = false;
        body.add(spring);
        scene.add(body);

        // ---- the bench it stands on ----
        const lino = new Slab(low ? 256 : 512, low ? 256 : 512);
        lino.each((x, y, i) => {
            const n = fbm(x / 60, y / 60),
                f = noise(x / 2.1, y / 2.1),
                v = 0.9 + (n - 0.5) * 0.12 + (f - 0.5) * 0.05;
            lino.rgb[i * 3] = 0.6 * v;
            lino.rgb[i * 3 + 1] = 0.57 * v;
            lino.rgb[i * 3 + 2] = 0.52 * v;
            lino.h[i] = f * 0.25;
            lino.rough[i] = 0.62 + n * 0.2;
        });
        const top = new PlaneGeometry(70, 60).rotateX(-Math.PI / 2),
            tu = top.getAttribute("uv");
        for (let i = 0; i < tu.count; i++) tu.setXY(i, tu.getX(i) * 7, tu.getY(i) * 6);
        const bench = new Mesh(top, new MeshStandardMaterial(lino.bake(0.7, true)));
        bench.position.y = -2.4;
        bench.receiveShadow = true;
        scene.add(bench);
        // Contact shade, so the casting has weight even when the sun is gone.
        const ao = new Mesh(
            new PlaneGeometry(21, 21).rotateX(-Math.PI / 2),
            new MeshBasicMaterial({
                transparent: true,
                depthWrite: false,
                map: picture(256, 256, g => {
                    const q = g.createRadialGradient(128, 128, 84, 128, 128, 128);
                    q.addColorStop(0, "rgba(20,18,16,.75)");
                    q.addColorStop(0.35, "rgba(20,18,16,.28)");
                    q.addColorStop(1, "rgba(20,18,16,0)");
                    g.fillStyle = q;
                    g.fillRect(0, 0, 256, 256);
                })
            })
        );
        ao.position.y = -2.37;
        ao.renderOrder = 1;
        scene.add(ao);
        // The works drawing it was built from, with somebody's opinion in red pencil.
        const sheet = new Mesh(
            new PlaneGeometry(9, 6.4).rotateX(-Math.PI / 2),
            new MeshStandardMaterial({
                roughness: 0.9,
                map: picture(1024, 728, g => {
                    g.fillStyle = "#ece7da";
                    g.fillRect(0, 0, 1024, 728);
                    g.strokeStyle = "#3d4a5c";
                    g.lineWidth = 3;
                    g.strokeRect(26, 26, 972, 676);
                    g.lineWidth = 2;
                    for (const [x, R0] of [
                        [330, 230],
                        [330, 205],
                        [330, 140]
                    ] as const) {
                        g.beginPath();
                        g.arc(x, 350, R0, 0, TAU);
                        g.stroke();
                    }
                    for (let i = 0; i < 54; i++) {
                        const a = (i / 54) * TAU;
                        g.beginPath();
                        g.moveTo(330 + Math.cos(a) * 230, 350 + Math.sin(a) * 230);
                        g.lineTo(330 + Math.cos(a + 0.03) * 242, 350 + Math.sin(a + 0.03) * 242);
                        g.stroke();
                    }
                    g.setLineDash([18, 6, 4, 6]);
                    g.beginPath();
                    g.moveTo(60, 350);
                    g.lineTo(600, 350);
                    g.moveTo(330, 80);
                    g.lineTo(330, 620);
                    g.stroke();
                    g.setLineDash([]);
                    g.strokeRect(690, 210, 250, 90);
                    g.strokeRect(720, 300, 190, 60);
                    g.fillStyle = "#3d4a5c";
                    g.font = "600 40px 'Barlow Condensed', sans-serif";
                    g.fillText("DREHWERK", 700, 590);
                    g.font = "600 26px 'Barlow Condensed', sans-serif";
                    g.fillText("M 1:5   Bl. 15", 700, 630);
                    g.strokeRect(680, 545, 290, 120);
                    g.strokeStyle = g.fillStyle = "#c5281c";
                    g.lineWidth = 5;
                    g.beginPath();
                    g.ellipse(462, 520, 74, 46, 0.3, 0, TAU);
                    g.stroke();
                    g.save();
                    g.translate(500, 640);
                    g.rotate(-0.09);
                    g.font = "italic 600 44px 'Barlow Condensed', sans-serif";
                    g.fillText("z’vü!", 0, 0);
                    g.restore();
                })
            })
        );
        sheet.position.set(9.3, -2.385, -6.4);
        sheet.rotation.y = -0.34;
        sheet.receiveShadow = true;
        scene.add(sheet);
        const tools: BufferGeometry[] = [];
        // Screwdriver, pencil, a few screws nobody can place any more.
        tools.push(
            put(put(cyl(0.09, 0.09, 3, 10), 0, 0, 0, 0, 0, Math.PI / 2), -9.6, -2.25, -3.2, 0, 0.9, 0)
        );
        const steelMesh = new Mesh(
            merge([
                ...tools,
                ...[0, 1, 2, 3, 4, 5].map(i => {
                    const r = rng(40 + i),
                        x = (i % 2 ? 1 : -1) * (8.6 + r() * 1.6),
                        z = -1 + r() * 8;
                    return put(
                        merge([
                            put(cyl(0.2, 0.2, 0.12, 6), 0, 0.3, 0),
                            put(cyl(0.09, 0.08, 0.5, 10), 0, 0, 0)
                        ]),
                        x,
                        -2.3,
                        z,
                        Math.PI / 2,
                        r() * 6,
                        0
                    );
                })
            ]),
            new MeshStandardMaterial({ color: "#8d949a", metalness: 1, roughness: 0.3 })
        );
        const grips = new Mesh(
            merge([
                put(
                    put(cyl(0.3, 0.24, 1.8, 12), 0, 0, 0, 0, 0, Math.PI / 2),
                    -9.6 - Math.cos(0.9) * -2.2,
                    -2.12,
                    -3.2 + Math.sin(0.9) * -2.2,
                    0,
                    0.9,
                    0
                ),
                put(
                    put(cyl(0.09, 0.09, 4.2, 6), 0, 0, 0, 0, 0, Math.PI / 2),
                    9.6,
                    -2.28,
                    -4.6,
                    0,
                    -0.9,
                    0
                )
            ]),
            new MeshStandardMaterial({ color: "#b3321f", roughness: 0.35 })
        );
        steelMesh.castShadow = grips.castShadow = true;
        scene.add(steelMesh, grips);

        // ---- late morning through a big window ----
        sun = new DirectionalLight("#fff1d8", 3.4);
        sun.position.set(-9, 12.5, -7);
        sun.castShadow = true;
        sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
        Object.assign(sun.shadow.camera, {
            left: -14,
            right: 14,
            top: 14,
            bottom: -14,
            near: 0.5,
            far: 40
        });
        sun.shadow.bias = -0.0004;
        sun.shadow.normalBias = 0.03;
        sun.shadow.radius = 6;
        // The glazing bars exist only to throw their shadow.
        const bars: BufferGeometry[] = [];
        for (const x of [-9.6, 4.4, 18]) bars.push(put(new BoxGeometry(0.8, 40, 0.1), x, 0, 0));
        for (const y of [-8, 7.6]) bars.push(put(new BoxGeometry(50, 0.8, 0.1), 0, y, 0));
        const grid = new Mesh(
            merge(bars),
            new MeshBasicMaterial({ colorWrite: false, depthWrite: false })
        );
        grid.castShadow = true;
        grid.position.copy(sun.position).multiplyScalar(0.8);
        grid.lookAt(0, 0, 0);
        grid.frustumCulled = false;
        sky = new HemisphereLight("#dfe9f2", "#8c7c64", 0.95);
        ember = new PointLight("#ff3a14", 0, 9, 1.5);
        ember.position.set(0, 1.5, 0);
        scene.add(sun, grid, sky, ember);

        frame = new Framer(ctx, (p, n, f) => {
            const k = clamp(n / 15);
            f.fov = 34;
            // Leans in as it winds up.
            f.elev = mix(mix(47, 43, k), mix(63, 57, k), p);
            f.halfW = mix(9.4, 7.35, p) * mix(1, 0.96, k);
            f.halfH = mix(6.1, 7, p) * mix(1, 0.95, k);
            f.y = -0.6;
            f.z = mix(0.35, 0.2, p);
            fog.near = (f.halfW / Math.tan(0.3) / Math.max(0.5, stage.camera.aspect)) * 1.15;
            fog.far = fog.near + 40;
        });
    };

    return {
        name: "stube-drehwerk",
        init: build,
        sync(v, ctx) {
            ctx.shared.world = { name: "drehwerk", count: () => shown };
            const c = v.phase === "playing" ? v.total : 0;
            apply(c);
            up.set(want);
            vel.fill(0);
            stress = cloud = smooth(9, 15, c);
            sprung = burst = 0;
            spring.visible = false;
            placeCups(ctx);
            riderGo(ctx, v.phase === "over" ? v.winner : v.turn);
            riderA = riderTo;
            frame.cut(c);
        },
        on: {
            joined: (_, ctx) => placeCups(ctx),
            left: (_, ctx) => placeCups(ctx),
            async started(_, ctx) {
                // A test run: wind it all the way up and let it rattle home.
                await turnTo(ctx, 15, 620, ease.inOut);
                await turnTo(ctx, 0, 560, ease.in);
                needle.kick(-3, 0);
            },
            turn(e, ctx) {
                riderGo(ctx, e.id);
            },
            async settled(e, ctx) {
                if (!e.counted) {
                    needle.kick(1.4, 0);
                    return ctx.clock.wait(120);
                }
                if (e.bust) {
                    await turnTo(ctx, 15, 90 + (15 - Math.min(15, shown)) * 45, ease.in);
                    await turnTo(ctx, 15.7, 90, ease.in, e.total);
                    needle.kick(-9, 0);
                    if (!calm) ctx.rig.shake(0.5);
                    return;
                }
                await click(ctx, e.total, e.total);
            },
            async died(e, ctx) {
                const p = ctx.seat(e.id).pos;
                spring.position.set(p.x, seatY, p.z);
                spring.rotation.set(0.25, 0, 0.18);
                spring.visible = true;
                // Every pin goes off like a cork, then the light inside dies.
                void ctx.clock.tween(
                    calm ? 500 : 640,
                    k => (burst = Math.sin(Math.min(1, k * 1.02) * Math.PI) ** 0.7),
                    ease.out
                );
                await ctx.clock.tween(
                    620,
                    k => (sprung = 1 - Math.exp(-k * 6) * Math.cos(k * 19)),
                    ease.linear
                );
                await ctx.clock.wait(180);
                void ctx.clock
                    .tween(700, k => (sprung = 1 - k), ease.in, 300)
                    .then(() => (spring.visible = false));
                // Nothing holds it any more.
                await turnTo(ctx, 0, 900, ease.in, 0);
                needle.kick(-6, 0);
                if (!calm) ctx.rig.shake(0.3);
                await ctx.clock.wait(260);
            },
            async owed(e, ctx) {
                if (shown < 1) apply(e.from);
                const n = shown;
                await turnTo(ctx, n + 0.22, 150, ease.out, n);
                pawl.userData.open = 1;
                await ctx.clock.wait(60);
                await turnTo(ctx, 0, 520 + n * 48, x => x ** 1.7);
                pawl.userData.open = 0;
                needle.kick(-7, 0);
                if (!calm) ctx.rig.shake(0.22);
            },
            async over(e, ctx) {
                riderGo(ctx, e.winner);
                for (let i = 1; i < 16; i++) void ctx.clock.wait(i * 45).then(() => (vel[i] = 11));
                // On a slow machine the reset can already be queued: the winner still gets a moment.
                return ctx.clock.wait(1600);
            },
            reset(_, ctx) {
                apply(0);
                placeCups(ctx);
                frame.go(0, 600);
            }
        },
        update(dt, t, ctx) {
            // The loop already runs while the workshop is still painting textures.
            if (!frame) return;
            frame.watch(shown);
            if (seatCount !== ctx.view().players.length) placeCups(ctx);
            needle.step(dt);
            const heat = smooth(9, 15, shown);
            stress += (heat - stress) * Math.min(1, dt * 6);
            cloud += (smooth(8.5, 15, shown) - cloud) * Math.min(1, dt * 3);
            const tremble = calm
                ? 0
                : stress * stress * (Math.sin(t * 71) + Math.sin(t * 97 + 1)) * 0.0055;
            wheel.rotation.y = -(ZERO + shown * STEP + needle.x * 0.02 + tremble);
            // One turn of the crank per count, winding with the needle.
            crankG.rotation.y = -spin * TAU - 0.9;
            const pd = pawl.userData;
            pd.kick = (pd.kick ?? 0) * Math.exp(-dt * 16);
            pd.a = mix(pd.a ?? 0, pd.open ? 0.55 : 0, Math.min(1, dt * 22));
            pawl.rotation.y = -(ZERO - 0.3) + Math.PI / 2 + 2.72 - pd.kick * 0.16 - pd.a;
            // Number drums, with a proper carry.
            const one = read,
                tenF = Math.floor(read / 10) + smooth(9, 10, read % 10);
            ones.rotation.x = drumAngle(one);
            tens.rotation.x = drumAngle(tenF);
            // Pins are sprung.
            for (let i = 1; i < 16; i++) {
                vel[i] += ((want[i]! - up[i]!) * 900 - vel[i]! * 34) * Math.min(dt, 0.03);
                up[i] = clamp(up[i]! + vel[i]! * Math.min(dt, 0.03), -0.05, 1.7);
                const a = angleOf(i),
                    wob = calm ? 0 : stress * stress * Math.sin(t * 60 + i * 2.1) * 0.012;
                M4.makeTranslation(
                    Math.cos(a) * R_PIN,
                    0.2 + up[i]! * 0.78 + wob + burst * (0.7 + noise(i * 3.1, 2) * 1.5),
                    Math.sin(a) * R_PIN
                );
                pins.setMatrixAt(i - 1, M4);
                if (i < 10) caps.setMatrixAt(i - 1, M4);
                else hot.setMatrixAt(i - 10, M4);
            }
            pins.instanceMatrix.needsUpdate =
                caps.instanceMatrix.needsUpdate =
                hot.instanceMatrix.needsUpdate =
                    true;
            riderA += (riderTo - riderA) * (1 - Math.exp(-dt * 9));
            rider.rotation.y = -riderA;
            rider.position.y = Math.abs(Math.sin(t * 2.4)) * 0.05;
            if (spring.visible) spring.scale.set(1.25, Math.max(0.03, sprung * 1.5), 1.25);
            // Clouds roll in, and the thing starts to glow from inside.
            sun.intensity = mix(4.2, 1.3, cloud);
            sky.intensity = mix(0.7, 0.5, cloud);
            ctx.stage.scene.environmentIntensity = mix(0.85, 0.5, cloud);
            const pulse = calm ? 1 : 0.78 + 0.22 * Math.sin(t * mix(3, 7, stress));
            lit.emissiveIntensity = smooth(9.4, 10, shown) * mix(0.7, 1.25, stress) * pulse;
            ember.intensity = smooth(9.4, 10, shown) * mix(4, 20, stress) * pulse * (1 + burst * 2.5);
            slit.color.setRGB(stress * 5 * pulse, stress * 0.75 * pulse, stress * 0.12);
            body.position.y = tremble * 0.9;
        }
    };
}
/** Figure n sits at 36 (n + 0.5) degrees; bring it to 88 degrees, just on my side of the top. */
const drumAngle = (n: number) => (n + 0.5) * (TAU / 10) - (88 * Math.PI) / 180;
