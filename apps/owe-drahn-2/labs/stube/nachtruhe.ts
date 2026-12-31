/**
 * Take c, "Nachtruhe". The table is the volume knob of the loudest radio in a council estate courtyard, well after
 * ten at night. Every count wakes one more flat: the lit windows are the count. At ten somebody hangs a bedsheet
 * out that says what to do. Owe drahn turns the music down and the house goes back to sleep, window by window.
 */
import { fonts } from "./google.ts";
import { ToneMappingMode } from "postprocessing";
import {
    AdditiveBlending,
    BoxGeometry,
    CanvasTexture,
    CircleGeometry,
    Color,
    DirectionalLight,
    DoubleSide,
    ExtrudeGeometry,
    Group,
    HemisphereLight,
    InstancedBufferAttribute,
    InstancedMesh,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    PointLight,
    RingGeometry,
    ShaderMaterial,
    Shape,
    TorusGeometry,
    type BufferGeometry,
    type Texture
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
    rideAlong,
    rng,
    Slab,
    smooth,
    Swing,
    TAU
} from "../../src/places/kit.ts";

const STEP = (20 * Math.PI) / 180,
    ZERO = Math.PI / 2 + (30 * Math.PI) / 180,
    GROUND = -0.8,
    WALL = -8.8,
    COLS = 5,
    ROWS = 3,
    WX = 2.5,
    WW = 1.24,
    WH = 1.26,
    WY = 1.72;
const winX = (i: number) => ((i % COLS) - 2) * WX,
    winY = (i: number) => 3.86 + Math.floor(i / COLS) * WY;
/** Flats wake up in this order: bottom floor first, but not politely from left to right. */
const ORDER = [1, 3, 0, 2, 4, 7, 5, 9, 6, 8, 12, 10, 14, 11, 13];

/** Fifteen neighbours, one per flat, as shadow puppets. Cell space: x -0.5..0.5, y 0 (sill) up to 1. */
function neighbours() {
    const W = 176,
        H = 192,
        c = Object.assign(document.createElement("canvas"), { width: W * COLS, height: H * ROWS }),
        g = c.getContext("2d")!;
    g.fillStyle = g.strokeStyle = "#fff";
    g.lineCap = g.lineJoin = "round";
    const dot = (x: number, y: number, r: number, sy = 1) => {
            g.beginPath();
            g.ellipse(x, y, r, r * sy, 0, 0, TAU);
            g.fill();
        },
        line = (w: number, ...p: [number, number][]) => {
            g.lineWidth = w;
            g.beginPath();
            p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
            g.stroke();
        },
        blob = (...p: [number, number][]) => {
            g.beginPath();
            p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
            g.fill();
        },
        bust = (x: number, y: number, r: number, w: number) => {
            dot(x, y, r, 1.18);
            line(r * 0.9, [x, y], [x, y - r * 1.7]);
            g.beginPath();
            g.moveTo(x - w, -0.05);
            g.bezierCurveTo(x - w, y - r * 1.5, x - w * 0.5, y - r * 1.75, x, y - r * 1.75);
            g.bezierCurveTo(x + w * 0.5, y - r * 1.75, x + w, y - r * 1.5, x + w, -0.05);
            g.fill();
        };
    const who: (() => void)[] = [
        // Curlers.
        () => {
            bust(0, 0.56, 0.12, 0.25);
            for (let i = 0; i < 7; i++)
                dot(Math.cos(0.1 + i * 0.49) * 0.145, 0.6 + Math.sin(0.1 + i * 0.49) * 0.14, 0.045);
        },
        // The caretaker, moustache and broom.
        () => {
            bust(-0.08, 0.58, 0.125, 0.29);
            line(0.045, [-0.2, 0.52], [0.05, 0.52]);
            line(0.035, [0.3, 0], [0.3, 0.8]);
            blob([0.2, 0.78], [0.4, 0.78], [0.43, 0.97], [0.17, 0.97]);
            line(0.07, [0.1, 0.3], [0.3, 0.42]);
        },
        // A cat that was asleep on the radiator.
        () => {
            blob([-0.24, 0], [-0.2, 0.26], [-0.05, 0.4], [0.12, 0.34], [0.22, 0.1], [0.24, 0]);
            dot(-0.1, 0.43, 0.115);
            blob([-0.2, 0.47], [-0.19, 0.61], [-0.1, 0.53]);
            blob([-0.09, 0.53], [-0.01, 0.61], [0.01, 0.47]);
            line(0.05, [0.2, 0.05], [0.34, 0.12], [0.35, 0.34], [0.29, 0.42]);
        },
        // Pillow on the sill, arms folded, seen everything since 1961.
        () => {
            bust(0, 0.5, 0.125, 0.33);
            dot(0, 0.67, 0.07);
            g.beginPath();
            g.ellipse(0, 0.06, 0.42, 0.11, 0, 0, TAU);
            g.fill();
        },
        // Fist.
        () => {
            bust(-0.08, 0.54, 0.12, 0.27);
            line(0.085, [0.12, 0.27], [0.31, 0.38], [0.29, 0.66]);
            dot(0.29, 0.73, 0.075);
        },
        // On the phone already.
        () => {
            bust(0.04, 0.55, 0.125, 0.25);
            dot(0.04, 0.63, 0.15, 0.75);
            line(0.07, [0.24, 0.18], [0.32, 0.34], [0.19, 0.5]);
            line(0.055, [0.2, 0.42], [0.18, 0.63]);
        },
        // Child on a chair with a bear.
        () => {
            bust(-0.1, 0.4, 0.115, 0.17);
            line(0.03, [-0.1, 0.53], [-0.06, 0.6]);
            dot(0.2, 0.2, 0.12);
            dot(0.2, 0.38, 0.09);
            dot(0.13, 0.46, 0.04);
            dot(0.27, 0.46, 0.04);
        },
        // Nightcap.
        () => {
            bust(0, 0.52, 0.12, 0.26);
            blob([-0.14, 0.57], [0.14, 0.57], [0.1, 0.75], [0.27, 0.72], [0.02, 0.84]);
            dot(0.28, 0.7, 0.04);
        },
        // Binoculars.
        () => {
            bust(0, 0.56, 0.12, 0.26);
            line(0.07, [-0.2, 0.2], [-0.27, 0.42], [-0.07, 0.55]);
            line(0.07, [0.2, 0.2], [0.27, 0.42], [0.07, 0.55]);
            dot(-0.075, 0.57, 0.075);
            dot(0.075, 0.57, 0.075);
            line(0.1, [-0.16, 0.57], [0.16, 0.57]);
        },
        // Dachshund, furious.
        () => {
            line(0.17, [-0.22, 0.24], [0.2, 0.22]);
            line(0.13, [0.16, 0.25], [0.24, 0.42]);
            line(0.09, [0.22, 0.47], [0.4, 0.55]);
            line(0.045, [0.25, 0.41], [0.38, 0.4]);
            line(0.07, [0.18, 0.48], [0.13, 0.32]);
            line(0.04, [-0.28, 0.27], [-0.4, 0.44]);
            for (const x of [-0.24, -0.14, 0.12, 0.22]) line(0.06, [x, 0.2], [x, 0]);
        },
        // A couple who disagree about whose turn it is to shout.
        () => {
            bust(-0.2, 0.55, 0.105, 0.19);
            bust(0.2, 0.48, 0.1, 0.18);
            dot(0.2, 0.55, 0.13, 0.8);
            line(0.055, [0.06, 0.2], [-0.02, 0.38]);
        },
        // Two arms in the air.
        () => {
            bust(0, 0.5, 0.12, 0.24);
            line(0.08, [-0.18, 0.22], [-0.33, 0.45], [-0.28, 0.76]);
            line(0.08, [0.18, 0.22], [0.33, 0.45], [0.28, 0.76]);
            dot(-0.28, 0.81, 0.06);
            dot(0.28, 0.81, 0.06);
        },
        // Baby, also awake now.
        () => {
            bust(-0.05, 0.6, 0.115, 0.27);
            dot(-0.05, 0.72, 0.075);
            dot(0.2, 0.42, 0.095);
            line(0.17, [0.02, 0.24], [0.2, 0.28]);
            line(0.04, [0.26, 0.46], [0.36, 0.56]);
        },
        // Wooden spoon and pot lid.
        () => {
            bust(-0.03, 0.54, 0.12, 0.25);
            dot(-0.32, 0.5, 0.15);
            line(0.08, [-0.2, 0.2], [-0.3, 0.42]);
            line(0.08, [0.18, 0.2], [0.28, 0.42]);
            line(0.035, [0.28, 0.42], [0.2, 0.74]);
            dot(0.19, 0.8, 0.055, 1.4);
        },
        // The retired tenor, unfortunately inspired.
        () => {
            bust(0, 0.55, 0.135, 0.34);
            line(0.09, [0.24, 0.26], [0.4, 0.4], [0.43, 0.6]);
            blob([-0.12, 0.33], [0, 0.29], [-0.12, 0.24]);
            blob([0.12, 0.33], [0, 0.29], [0.12, 0.24]);
        }
    ];
    who.forEach((f, i) => {
        g.save();
        g.beginPath();
        g.rect((i % COLS) * W, Math.floor(i / COLS) * H, W, H);
        g.clip();
        g.translate((i % COLS) * W + W / 2, (Math.floor(i / COLS) + 1) * H);
        g.scale(H * 0.92, -H * 0.92);
        f();
        g.restore();
    });
    const t = new CanvasTexture(c);
    t.anisotropy = 4;
    return t;
}

export function nachtruhe(o: { seatY?: number } = {}): Act {
    const seatY = o.seatY ?? GROUND;
    let knob: Group,
        windows: InstancedMesh,
        lit: InstancedBufferAttribute,
        glassMat: ShaderMaterial,
        bars: InstancedMesh;
    let number: CanvasTexture,
        numberG: CanvasRenderingContext2D,
        plate: Mesh,
        sheetA: Mesh,
        sheetB: Mesh;
    let moon: DirectionalLight,
        house: DirectionalLight,
        police: DirectionalLight,
        porch: PointLight,
        sky: HemisphereLight;
    let spill: ShaderMaterial, torch: Mesh, frame: Framer;
    let shown = 0,
        drawn = -1,
        blackout = 0,
        siren = 0,
        sirenT = 0,
        wideAwake = 0,
        lobby = 0,
        torchX = 0,
        torchZ = 6.3,
        toX = 0,
        toZ = 6.3,
        dropA = 0,
        dropB = 0;
    const glow = new Float32Array(15),
        wobble = new Swing(380, 9),
        tint = new Color();

    const label = (n: number) => {
        if (n === drawn) return;
        drawn = n;
        const g = numberG;
        g.fillStyle = "#fff4d6";
        g.fillRect(0, 0, 256, 192);
        g.fillStyle = n >= 10 ? "#b3170f" : "#14222b";
        g.textAlign = "center";
        g.font = "800 170px 'Jost', 'Futura', sans-serif";
        g.fillText(String(n), 128, 156);
        number.needsUpdate = true;
    };
    const apply = (ctx: Ctx, c: number, num = c) => {
        rideAlong(ctx, -(c - shown) * STEP);
        shown = c;
        label(Math.max(0, Math.round(num)));
    };
    const turnTo = (ctx: Ctx, to: number, ms: number, e = ease.inOut, num = to) => {
        const a = shown,
            b = drawn;
        frame.go(Math.min(15, to), ms * 1.3);
        return ctx.clock.tween(ms, k => apply(ctx, mix(a, to, k), mix(b, num, k)), e);
    };
    const lightOn = (ctx: Ctx, id: string | null) => {
        if (!id) return;
        const p = ctx.seat(id).pos;
        toX = p.x;
        toZ = p.z;
    };

    const build = async (ctx: Ctx) => {
        const { stage } = ctx,
            { scene } = stage,
            low = stage.quality === "low";
        await fonts("family=Jost:wght@600;800&family=Rock+Salt", [
            "800 40px 'Jost'",
            "600 40px 'Jost'",
            "40px 'Rock Salt'"
        ]);
        stage.tone.mode = ToneMappingMode.ACES_FILMIC;
        stage.bloom.intensity = 0.7;
        stage.bloom.luminanceMaterial.threshold = 1;
        stage.vignette.darkness = 0.5;
        scene.background = new Color("#0a1a20");
        scene.environment = reflections(ctx, s => {
            s.background = new Color("#0c2026");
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
            pane(3, 3, -5, 7, 4, "#a9d3da", 7);
            for (let i = 0; i < 5; i++) pane(0.8, 1, -4 + i * 2, 3, -7, "#ffbf66", 3);
        });
        scene.environmentIntensity = 0.5;

        // ---- stucco ----
        const stucco = new Slab(low ? 256 : 512, low ? 256 : 512);
        stucco.each((x, y, i) => {
            const a = (x / stucco.w) * 8,
                b = (y / stucco.w) * 8,
                n = fbm(a, b),
                f = noise(x / 2.2, y / 2.2),
                v = 0.78 + n * 0.34 + (f - 0.5) * 0.08;
            stucco.rgb[i * 3] = stucco.rgb[i * 3 + 1] = stucco.rgb[i * 3 + 2] = v * 0.86;
            stucco.h[i] = f * 0.9 + n * 2;
            stucco.rough[i] = 0.9;
        });
        const wallMat = new MeshStandardMaterial({ ...stucco.bake(0.7, true), vertexColors: true });
        const solid: BufferGeometry[] = [];
        const B = (
            w: number,
            h: number,
            d: number,
            x: number,
            y: number,
            z: number,
            c: string,
            ry = 0
        ) => {
            const g = new BoxGeometry(w, h, d),
                u = g.getAttribute("uv"),
                n = g.getAttribute("normal");
            for (let i = 0; i < u.count; i++) {
                const side = Math.abs(n.getX(i)) > 0.5 ? d : w;
                u.setXY(
                    i,
                    (u.getX(i) * side) / 6,
                    (u.getY(i) * (Math.abs(n.getY(i)) > 0.5 ? d : h)) / 6
                );
            }
            solid.push(put(g, x, y, z, 0, ry, 0, c));
        };
        const OCHRE = "#d3a357",
            BRICK = "#a5482f",
            STONE = "#cfc3a4";
        // Main house: a red ground floor, yellow above, like half the estates in the city.
        B(14.4, 6.3, 1, 0, 5.9, WALL - 0.5, OCHRE);
        B(14.8, 3.6, 1.2, 0, GROUND + 1.75, WALL - 0.45, BRICK);
        B(15, 0.2, 1.5, 0, 2.86, WALL - 0.45, STONE);
        B(15.2, 0.32, 1.7, 0, 9.1, WALL - 0.45, STONE);
        // Wings, everybody there is on holiday.
        for (const s of [-1, 1]) {
            B(1, 12, 22, s * 10.6, GROUND + 6, WALL + 10, OCHRE);
            B(1.16, 3.6, 22, s * 10.6, GROUND + 1.8, WALL + 10, BRICK);
            B(1.3, 0.2, 22, s * 10.6, 2.86, WALL + 10, STONE);
            for (let i = 0; i < 9; i++) {
                const z = WALL + 3.6 + (i % 3) * 3.1,
                    y = 3.86 + Math.floor(i / 3) * WY;
                B(0.06, WH, WW, s * 10.09, y, z, "#0f2126");
                B(0.34, 0.11, WW + 0.36, s * 10, y - WH / 2 - 0.05, z, STONE);
                B(0.16, 0.12, WW + 0.24, s * 10.05, y + WH / 2 + 0.04, z, STONE);
                B(0.1, WH, 0.06, s * 10.05, y, z, "#8d8570");
            }
            B(3.4, 13, 3, s * 9, GROUND + 6.5, WALL - 0.8, BRICK);
            B(3.8, 0.36, 3.4, s * 9, GROUND + 13, WALL - 0.8, STONE);
        }
        for (const x of [-5.2, -4.5, 3.6]) B(0.5, 1.4, 0.6, x, 9.9, WALL - 0.8, BRICK);
        // Sills and frames.
        for (let i = 0; i < 15; i++) {
            B(WW + 0.36, 0.11, 0.34, winX(i), winY(i) - WH / 2 - 0.05, WALL + 0.12, STONE);
            for (const s of [-1, 1])
                B(0.12, WH + 0.1, 0.16, winX(i) + (s * (WW + 0.1)) / 2, winY(i), WALL + 0.06, STONE);
            B(WW + 0.24, 0.12, 0.16, winX(i), winY(i) + WH / 2 + 0.04, WALL + 0.06, STONE);
            B(0.05, WH, 0.08, winX(i), winY(i), WALL + 0.06, "#8d8570");
        }
        // Doorway with a round arch, and two cellar windows nobody looks into.
        B(2.5, 3.1, 0.3, 0, GROUND + 1.55, WALL + 0.24, STONE);
        for (const x of [-5.2, -2.9, 2.9, 5.2])
            B(1.3, 0.62, 0.1, x, GROUND + 0.75, WALL + 0.16, "#17262a");
        const houseMesh = new Mesh(merge(solid), wallMat);
        houseMesh.castShadow = houseMesh.receiveShadow = true;
        scene.add(houseMesh);

        // Red letters, as on every one of them.
        const letters = new Mesh(
            new PlaneGeometry(10.6, 0.55),
            new MeshBasicMaterial({
                transparent: true,
                map: picture(2048, 106, g => {
                    g.font = "600 50px 'Jost', sans-serif";
                    g.textAlign = "center";
                    g.letterSpacing = "11px";
                    g.fillStyle = "rgba(10,8,6,.55)";
                    g.fillText("ERBAUT VON DER GEMEINDE WIEN IN DEN JAHREN 1930–1931", 1028, 82);
                    g.fillStyle = "#8f2419";
                    g.fillText("ERBAUT VON DER GEMEINDE WIEN IN DEN JAHREN 1930–1931", 1024, 77);
                })
            })
        );
        letters.position.set(0, 8.4, WALL + 0.02);
        scene.add(letters);

        // ---- the flats ----
        lit = new InstancedBufferAttribute(new Float32Array(15), 1);
        const cell = new InstancedBufferAttribute(new Float32Array(45), 3),
            lamps = new InstancedBufferAttribute(new Float32Array(45), 3),
            pg = new PlaneGeometry(WW, WH);
        // Not everyone buys the same bulbs, and somebody fell asleep in front of the telly.
        const bulbs = [
            "#ffc56a",
            "#ffb04e",
            "#ffd894",
            "#ff9f52",
            "#ffcb70",
            "#8fc7d6",
            "#ffbd62",
            "#ffdf9e",
            "#ff8f5a",
            "#ffc873",
            "#f2dc84",
            "#ffb45a",
            "#ffd083",
            "#ffaa50",
            "#ffc66e"
        ];
        for (let i = 0; i < 15; i++) {
            cell.setXYZ(i, i % COLS, ROWS - 1 - Math.floor(i / COLS), i);
            tint.set(bulbs[i]!);
            lamps.setXYZ(i, tint.r, tint.g, tint.b);
        }
        lit.setUsage(35048);
        pg.setAttribute("lit", lit);
        pg.setAttribute("cell", cell);
        pg.setAttribute("bulb", lamps);
        glassMat = new ShaderMaterial({
            uniforms: {
                who: { value: neighbours() as Texture },
                t: { value: 0 },
                rage: { value: 0 },
                blue: { value: 0 }
            },
            vertexShader: `attribute float lit;attribute vec3 cell,bulb;varying vec2 q;varying float l;varying vec3 c,b;
void main(){q=uv;l=lit;c=cell;b=bulb;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
            fragmentShader: `uniform sampler2D who;uniform float t,rage,blue;varying vec2 q;varying float l;varying vec3 c,b;
void main(){
float s=c.z*1.7;
// Asleep: a cold pane with the sky in it.
vec3 dark=mix(vec3(.012,.03,.036),vec3(.05,.1,.115),smoothstep(.2,1.1,q.y+q.x*.35))+vec3(.1,.2,.5)*blue*.35;
// Awake: a lamp somewhere, curtains, and a person who has had enough.
vec2 lamp=vec2(.5+.3*sin(s*2.3),.72+.12*sin(s));
float g=exp(-dot((q-lamp)*vec2(1.6,1.),(q-lamp)*vec2(1.6,1.))*3.6);
float fold=.5+.5*sin(q.x*70.+sin(q.y*5.+s)*1.6);
float cur=smoothstep(.2,.13,min(q.x,1.-q.x)-.05*sin(q.y*3.+s));
vec3 room=b*(.42+1.7*g)*(1.-.12*step(.5,fract(q.y*5.+s))*step(q.y,.3));
room=mix(room,b*b*(.5+.35*fold),cur*.75);
float up=smoothstep(.55,1.,l);
vec2 p=q;p.y+=(1.-up)*.75;p.x+=sin(t*(7.+c.z*.6)+s*3.)*.016*rage;p.y-=abs(sin(t*(6.+c.z*.5)+s))*.035*rage;
float m=0.;if(p.y<1.&&p.x>0.&&p.x<1.)m=texture2D(who,(c.xy+clamp(p,.004,.996))/vec2(${COLS}.,${ROWS}.)).a;
room=mix(room,b*.045,m);
gl_FragColor=vec4(mix(dark,room*1.55,smoothstep(0.,.5,l)),1.);}`
        });
        windows = new InstancedMesh(pg, glassMat, 15);
        for (let i = 0; i < 15; i++)
            windows.setMatrixAt(i, M4.makeTranslation(winX(ORDER[i]!), winY(ORDER[i]!), WALL + 0.03));
        windows.frustumCulled = false;
        scene.add(windows);

        // ---- staircase number: the lamp over the door is the exact count ----
        const nc = Object.assign(document.createElement("canvas"), { width: 256, height: 192 });
        numberG = nc.getContext("2d")!;
        number = new CanvasTexture(nc);
        number.colorSpace = "srgb";
        number.anisotropy = 8;
        plate = new Mesh(new PlaneGeometry(1.86, 1.4), new MeshBasicMaterial({ map: number }));
        plate.position.set(0, 1.84, WALL + 0.86);
        const door: BufferGeometry[] = [
            put(new BoxGeometry(2.02, 1.56, 0.42), 0, 1.84, WALL + 0.63),
            put(new BoxGeometry(1.7, 2, 0.1), 0, GROUND + 1, WALL + 0.4),
            put(new BoxGeometry(2.3, 0.1, 0.6), 0, 2.68, WALL + 0.66)
        ];
        // Carpet beating bar, bins, a bicycle that has been there for years.
        for (const x of [-8.6, -6.2]) door.push(put(cyl(0.07, 0.07, 2.4, 10), x, GROUND + 1.2, -5.4));
        for (const y of [1.3, 2.35])
            door.push(put(cyl(0.06, 0.06, 2.6, 10), -7.4, GROUND + y, -5.4, 0, 0, Math.PI / 2));
        for (const x of [5.1, 6.35])
            door.push(put(new TorusGeometry(0.44, 0.04, 8, 28), x, GROUND + 0.48, WALL + 0.62, 0.12));
        const tube = (x1: number, y1: number, x2: number, y2: number) => {
            const L = Math.hypot(x2 - x1, y2 - y1);
            door.push(
                put(
                    cyl(0.035, 0.035, L, 6),
                    (x1 + x2) / 2,
                    GROUND + (y1 + y2) / 2,
                    WALL + 0.62,
                    0,
                    0,
                    Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2
                )
            );
        };
        tube(5.1, 0.48, 5.45, 1);
        tube(5.45, 1, 6.12, 1.02);
        tube(5.72, 0.46, 6.12, 1.02);
        tube(5.1, 0.48, 5.72, 0.46);
        tube(5.72, 0.46, 5.42, 1.12);
        tube(6.35, 0.48, 6.08, 1.2);
        tube(5.9, 1.2, 6.1, 1.24);
        const iron = new Mesh(
            merge(door),
            new MeshStandardMaterial({ color: "#1d3138", roughness: 0.5, metalness: 0.4 })
        );
        iron.castShadow = true;
        const bins = new Mesh(
            merge(
                [0, 1, 2].flatMap(i => [
                    put(cyl(0.46, 0.4, 1.15, 20), 7 + i * 0.98, GROUND + 0.58, -6 + i * 0.35),
                    put(
                        cyl(0.5, 0.5, 0.12, 20),
                        7 + i * 0.98,
                        GROUND + 1.2,
                        -6 + i * 0.35,
                        i === 1 ? 0.12 : 0
                    )
                ])
            ),
            new MeshStandardMaterial({ color: "#7c8a8b", metalness: 0.7, roughness: 0.42 })
        );
        bins.castShadow = bins.receiveShadow = true;
        const sign = new Mesh(
            new PlaneGeometry(1.5, 0.95),
            new MeshStandardMaterial({
                roughness: 0.35,
                map: picture(384, 243, g => {
                    g.fillStyle = "#e9e4d2";
                    g.fillRect(0, 0, 384, 243);
                    g.strokeStyle = g.fillStyle = "#17222a";
                    g.lineWidth = 8;
                    g.strokeRect(12, 12, 360, 219);
                    g.textAlign = "center";
                    g.font = "800 52px 'Jost', sans-serif";
                    g.fillText("BALLSPIELEN", 192, 78);
                    g.fillText("VERBOTEN", 192, 134);
                    g.font = "600 30px 'Jost', sans-serif";
                    g.fillText("Würfeln leider auch", 192, 190);
                })
            })
        );
        sign.position.set(2.45, 1.05, WALL + 0.2);
        scene.add(plate, iron, bins, sign);

        // ---- bedsheets with opinions ----
        const linen = (text: string[], size: number) => {
            const m = new Mesh(
                new PlaneGeometry(4.6, 1.7, 14, 1).translate(0, -0.85, 0),
                new MeshStandardMaterial({
                    roughness: 0.95,
                    side: DoubleSide,
                    emissive: "#ffffff",
                    emissiveIntensity: 0.2,
                    map: picture(1024, 378, g => {
                        g.fillStyle = "#efe9da";
                        g.fillRect(0, 0, 1024, 378);
                        g.fillStyle = "rgba(90,110,120,.14)";
                        for (let i = 0; i < 9; i++) g.fillRect(i * 118 + 20, 0, 26, 378);
                        g.fillStyle = "#b01a10";
                        g.textAlign = "center";
                        g.textBaseline = "middle";
                        g.font = `${size}px 'Rock Salt', 'Marker Felt', cursive`;
                        text.forEach((s, i) =>
                            g.fillText(s, 512, 378 * ((i + 0.55) / text.length), 940)
                        );
                    })
                })
            );
            const std = m.material as MeshStandardMaterial;
            std.emissiveMap = std.map;
            const p = m.geometry.getAttribute("position");
            for (let i = 0; i < p.count; i++)
                p.setZ(
                    i,
                    Math.sin(p.getX(i) * 3.4) * 0.07 +
                        (p.getY(i) < -0.5 ? Math.sin(p.getX(i) * 5) * 0.05 : 0)
                );
            m.geometry.computeVertexNormals();
            m.castShadow = true;
            m.scale.y = 0;
            return m;
        };
        sheetA = linen(["OWE DRAHN!"], 150);
        sheetB = linen(["RUHE!!"], 170);
        sheetA.position.set(-4.05, 3.16, WALL + 0.42);
        sheetB.position.set(4.05, 3.16, WALL + 0.42);
        scene.add(sheetA, sheetB);

        // ---- courtyard floor ----
        const px = low ? 1024 : 2048,
            yard = new Slab(px, px),
            U = px / 34,
            r = rng(17);
        const tone = Float32Array.from({ length: 4096 }, () => r());
        yard.each((x, y, i) => {
            const u = x / U / 1.3,
                row = Math.floor(y / U / 1.3),
                v = y / U / 1.3 - row,
                uu = u + (row % 2) * 0.5,
                col = Math.floor(uu),
                f = uu - col,
                e = Math.min(f, 1 - f, v, 1 - v),
                j = smooth(0.035, 0.012, e),
                q = tone[(row * 61 + col * 7) & 4095]!,
                n = fbm(x / U / 1.1, y / U / 1.1),
                s = noise(x / 2.3, y / 2.3),
                wet = smooth(0.5, 0.68, fbm(x / U / 2.6 + 30, y / U / 2.6));
            const k =
                (0.34 + q * 0.09 + n * 0.12 + (s - 0.5) * 0.06) * (1 - j * 0.6) * (1 - wet * 0.35);
            yard.rgb[i * 3] = k * 0.98;
            yard.rgb[i * 3 + 1] = k;
            yard.rgb[i * 3 + 2] = k * 0.96;
            yard.h[i] = (1 - j) * 2.5 * (1 - wet * 0.6) + s * 0.8 * (1 - wet) + q;
            yard.rough[i] = mix(0.85, 0.44, wet);
        });
        // Hopscotch in chalk, from hell to heaven, right where I stand.
        yard.stamp(
            g => {
                g.translate(px / 2, px / 2);
                g.scale(U, U);
                g.lineWidth = 0.055;
                const sq = (x: number, z: number, t: string) => {
                    g.strokeRect(x - 0.62 + r() * 0.03, z - 0.62, 1.24, 1.24);
                    g.font = "0.62px 'Rock Salt', cursive";
                    g.textAlign = "center";
                    g.textBaseline = "middle";
                    g.fillText(t, x, z);
                };
                g.save();
                g.translate(3.3, 8.3);
                g.rotate(-0.42);
                sq(0, 3.2, "1");
                sq(0, 1.96, "2");
                sq(-0.62, 0.72, "3");
                sq(0.62, 0.72, "4");
                sq(0, -0.52, "5");
                g.restore();
                g.save();
                g.translate(-4.4, 8.6);
                g.rotate(0.3);
                g.font = "0.7px 'Rock Salt', cursive";
                g.fillText("SEPP IS A", 0, 0);
                g.fillText("ANGSTHAS", 0.1, 1);
                g.restore();
            },
            0,
            (k, i) =>
                yard.tint(i, 0.86, 0.88, 0.84, k * (0.35 + noise((i % px) / 2.7, i / px / 2.7) * 0.6))
        );
        const floor = new Mesh(
            planar(new PlaneGeometry(34, 34).rotateX(-Math.PI / 2), 17),
            new MeshStandardMaterial({ ...yard.bake(px / 1500), envMapIntensity: 0.35 })
        );
        floor.position.y = GROUND;
        floor.receiveShadow = true;
        scene.add(floor);
        // Warm light falling out of the house on to the ground. Grows with the count.
        spill = new ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: AdditiveBlending,
            uniforms: { k: { value: 0 } },
            vertexShader: `varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
            fragmentShader: `varying vec2 q;uniform float k;void main(){float d=1.-q.y;float w=.72+.28*cos((q.x-.5)*6.2832*5.);
float a=exp(-d*3.2)*mix(w,1.,smoothstep(0.,.5,d))*smoothstep(0.,.12,q.x)*smoothstep(1.,.88,q.x);gl_FragColor=vec4(vec3(1.,.56,.2)*a*k*.42,1.);}`
        });
        const pool = new Mesh(new PlaneGeometry(17, 12).rotateX(-Math.PI / 2), spill);
        pool.position.set(0, GROUND + 0.012, WALL + 6.2);
        pool.renderOrder = 1;
        scene.add(pool);

        // ---- the radio ----
        const ivory = new MeshStandardMaterial({ color: "#d9cba4", roughness: 0.28 });
        const base = new Mesh(
            lathe(
                [
                    [4.6, -0.24],
                    [5.86, -0.24],
                    [5.96, -0.3],
                    [6.0, -0.42],
                    [6.04, GROUND]
                ],
                96
            ),
            ivory
        );
        base.castShadow = base.receiveShadow = true;
        const print = new Mesh(
            planar(new RingGeometry(4.9, 5.84, 128, 1).rotateX(-Math.PI / 2), 5.9),
            new MeshStandardMaterial({
                transparent: true,
                roughness: 0.3,
                map: (() => {
                    const N = low ? 1024 : 2048,
                        t = picture(N, N, g => {
                            g.translate(N / 2, N / 2);
                            g.scale(N / 11.8, N / 11.8);
                            g.fillStyle = "#33261a";
                            const round = (
                                t: string,
                                a: number,
                                R: number,
                                size: number,
                                flip = false
                            ) => {
                                g.font = `800 ${size}px 'Jost', sans-serif`;
                                g.textAlign = "center";
                                const w = [...t].map(ch => g.measureText(ch).width * 1.12),
                                    all = w.reduce((x, y) => x + y, 0);
                                let at = -all / 2;
                                [...t].forEach((ch, i) => {
                                    const m = at + w[i]! / 2;
                                    at += w[i]!;
                                    g.save();
                                    g.rotate(
                                        a +
                                            ((flip ? -1 : 1) * m) / R -
                                            (flip ? Math.PI / 2 : -Math.PI / 2)
                                    );
                                    g.translate(0, flip ? R : -R);
                                    g.fillText(ch, 0, 0);
                                    g.restore();
                                });
                            };
                            round("LEISE", Math.PI / 2 + 0.3, 5.45, 0.34, true);
                            round("LAUT", Math.PI / 2 - 0.3, 5.45, 0.34, true);
                        });
                    t.flipY = false;
                    return t;
                })()
            })
        );
        print.position.y = -0.232;
        scene.add(base, print);
        // The swelling wedge that every volume knob has, in fifteen lamps.
        bars = new InstancedMesh(new BoxGeometry(1, 0.1, 1), new MeshBasicMaterial(), 15);
        for (let i = 0; i < 15; i++) {
            const a = ZERO + (i + 1) * STEP,
                w = 0.12 + (i / 14) * 0.52;
            M4.makeRotationY(-a);
            M4.elements[0]! *= w;
            M4.elements[2]! *= w;
            const wide = 1.12;
            M4.elements[8]! *= wide;
            M4.elements[10]! *= wide;
            M4.setPosition(Math.cos(a) * (5.16 + w / 2), -0.2, Math.sin(a) * (5.16 + w / 2));
            bars.setMatrixAt(i, M4);
            bars.setColorAt(i, tint.set("#54452f"));
        }
        bars.frustumCulled = false;
        scene.add(bars);

        knob = new Group();
        const rib = new Shape(),
            NR = 84;
        for (let i = 0; i < NR; i++) {
            const a = (i / NR) * TAU,
                s = TAU / NR;
            rib[i ? "lineTo" : "moveTo"](Math.cos(a) * 4.86, Math.sin(a) * 4.86);
            rib.lineTo(Math.cos(a + s * 0.18) * 4.99, Math.sin(a + s * 0.18) * 4.99);
            rib.lineTo(Math.cos(a + s * 0.52) * 4.99, Math.sin(a + s * 0.52) * 4.99);
            rib.lineTo(Math.cos(a + s * 0.7) * 4.86, Math.sin(a + s * 0.7) * 4.86);
        }
        const bake = new MeshStandardMaterial({
            color: "#120c0b",
            roughness: 0.72,
            envMapIntensity: 1
        });
        const skirt = new Mesh(
            new ExtrudeGeometry(rib, {
                depth: 0.2,
                bevelEnabled: true,
                bevelSize: 0.05,
                bevelThickness: 0.05,
                bevelSegments: 2
            })
                .rotateX(Math.PI / 2)
                .translate(0, -0.055, 0),
            bake
        );
        skirt.castShadow = skirt.receiveShadow = true;
        // Spun metal cap: the dice land here.
        const capS = new Slab(px / 2, px / 2),
            cu = capS.w / 6.8;
        capS.each((x, y, i) => {
            const u = (x - capS.w / 2) / cu,
                v = (y - capS.w / 2) / cu,
                R = Math.hypot(u, v),
                gr = noise(R * 58, 3) * 0.65 + noise(R * 19, 8) * 0.35,
                n = fbm(u + 11, v + 4),
                k = 0.33 + gr * 0.1 + (n - 0.5) * 0.08;
            capS.rgb[i * 3] = k;
            capS.rgb[i * 3 + 1] = k * 0.98;
            capS.rgb[i * 3 + 2] = k * 0.93;
            capS.h[i] = gr * 2.2 - smooth(3.05, 3.2, R) * 2;
            capS.rough[i] = 0.5 + gr * 0.1 + n * 0.12;
        });
        const cap = new Mesh(
            planar(new CircleGeometry(3.3, 96).rotateX(-Math.PI / 2), 3.4),
            new MeshStandardMaterial({ ...capS.bake(px / 3400), metalness: 0.4, envMapIntensity: 1.1 })
        );
        cap.position.y = 0.004;
        cap.receiveShadow = true;
        // The pointer. Fat, white, no excuses.
        const mark = new Mesh(
            merge([put(new BoxGeometry(1.42, 0.06, 0.3), 4.13, 0.015, 0)]),
            new MeshStandardMaterial({
                color: "#fff3da",
                emissive: "#ffb648",
                emissiveIntensity: 0.9,
                roughness: 0.4
            })
        );
        knob.add(skirt, cap, mark);
        scene.add(knob);

        // Whoever is up gets the neighbour's torch in the face.
        torch = new Mesh(
            new CircleGeometry(1.55, 40).rotateX(-Math.PI / 2),
            new ShaderMaterial({
                transparent: true,
                depthWrite: false,
                blending: AdditiveBlending,
                vertexShader: `varying vec2 q;void main(){q=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
                fragmentShader: `varying vec2 q;void main(){float r=length(q);float a=smoothstep(1.,.72,r)*(.42+.2*smoothstep(.35,.8,r));gl_FragColor=vec4(vec3(1.,.9,.62)*a*.8,1.);}`
            })
        );
        torch.position.y = seatY + 0.03;
        torch.renderOrder = 2;
        scene.add(torch);

        // ---- light ----
        moon = new DirectionalLight("#a5d0d6", 1.5);
        moon.position.set(-7, 12, 6.5);
        moon.castShadow = true;
        moon.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
        Object.assign(moon.shadow.camera, {
            left: -13,
            right: 13,
            top: 13,
            bottom: -11,
            near: 0.5,
            far: 42
        });
        moon.shadow.bias = -0.0005;
        moon.shadow.normalBias = 0.03;
        moon.shadow.radius = 3;
        house = new DirectionalLight("#ff9f45", 0);
        house.position.set(0, 9, -7);
        police = new DirectionalLight("#2b62ff", 0);
        police.position.set(9, 4, 10);
        porch = new PointLight("#ffdca0", 14, 13, 1.6);
        porch.position.set(0, 2.2, WALL + 2.1);
        sky = new HemisphereLight("#2f5560", "#1a1410", 0.9);
        scene.add(moon, house, police, porch, sky);

        frame = new Framer(ctx, (p, n, f) => {
            const k = clamp(n / 15);
            f.fov = 34;
            f.elev = mix(mix(31, 29, k), 37, p);
            f.halfW = mix(9.4, 6.95, p);
            f.halfH = mix(8.05, 9, p) * mix(1, 0.98, k);
            f.y = mix(2.95, 1.9, p);
            f.z = mix(-1.3, -0.6, p);
        });
        label(0);
    };

    return {
        name: "stube-nachtruhe",
        init: build,
        sync(v, ctx) {
            ctx.shared.world = { name: "nachtruhe", count: () => shown };
            const c = v.phase === "playing" ? v.total : 0;
            shown = c;
            apply(ctx, c);
            for (let i = 0; i < 15; i++) glow[i] = c > i ? 1 : 0;
            blackout = siren = 0;
            wideAwake = v.phase === "over" ? 1 : 0;
            lobby = v.phase === "lobby" ? 1 : 0;
            dropA = c >= 10 ? 1 : 0;
            dropB = c >= 13 ? 1 : 0;
            lightOn(ctx, v.phase === "over" ? v.winner : v.turn);
            torchX = toX;
            torchZ = toZ;
            frame.cut(c);
        },
        on: {
            async started(_, ctx) {
                lobby = wideAwake = 0;
                // Somebody tests how loud it goes.
                await turnTo(ctx, 6, 420);
                await turnTo(ctx, 0, 520);
            },
            turn(e, ctx) {
                lightOn(ctx, e.id);
            },
            async settled(e, ctx) {
                if (!e.counted) {
                    wobble.kick(1.6, 0);
                    return ctx.clock.wait(140);
                }
                if (e.bust) {
                    await turnTo(ctx, 15, 110 + (15 - Math.min(15, shown)) * 45, ease.in);
                    await turnTo(ctx, 15.6, 120, ease.out, e.total);
                    wobble.kick(-8, 0);
                    if (!calm) ctx.rig.shake(0.5);
                    return ctx.clock.wait(180);
                }
                await turnTo(
                    ctx,
                    e.total,
                    220 + (e.total - e.before) * 45 + smooth(9, 15, e.total) * 180,
                    ease.out
                );
                wobble.kick(0.6 + e.total * 0.08, 0);
            },
            async died(e, ctx) {
                // The fuse goes, and then the blue light comes round the corner.
                await ctx.clock.tween(90, k => (blackout = k));
                sirenT = 0;
                lightOn(ctx, e.id);
                void ctx.clock.tween(260, k => (siren = k));
                await ctx.clock.wait(420);
                await turnTo(ctx, 0, 760, ease.inOut, 0);
                wobble.kick(-5, 0);
                await ctx.clock.wait(330);
                await ctx.clock.tween(520, k => (siren = 1 - k));
                blackout = 0;
            },
            async owed(e, ctx) {
                if (shown < 1) apply(ctx, e.from);
                const n = shown;
                await turnTo(ctx, Math.min(15.3, n + 0.3), 150, ease.out, n);
                await turnTo(ctx, 0, 620 + n * 50, x => x ** 1.5);
                wobble.kick(-6, 0);
                if (!calm) ctx.rig.shake(0.16);
                await ctx.clock.wait(160);
            },
            over(e, ctx) {
                lightOn(ctx, e.winner);
                wideAwake = 1;
                // On a slow machine the reset can already be queued: the winner still gets a moment.
                return ctx.clock.wait(1600);
            },
            reset(_, ctx) {
                wideAwake = 0;
                lobby = 1;
                apply(ctx, 0);
                frame.go(0, 600);
            }
        },
        update(dt, t, ctx) {
            // The loop already runs while the workshop is still painting textures.
            if (!frame) return;
            frame.watch(shown);
            wobble.step(dt);
            const heat = smooth(9, 15, shown),
                off = 1 - blackout;
            // A knob this loud does not sit still.
            const buzz = calm ? 0 : heat * Math.sin(t * 83) * 0.006;
            knob.rotation.y = -(ZERO + shown * STEP + wobble.x * 0.012 + buzz);
            knob.position.y = calm ? 0 : Math.abs(Math.sin(t * 9.2)) * 0.012 * heat;
            let sum = 0;
            for (let i = 0; i < 15; i++) {
                // On: a hand on the switch. Off: just as quick. Winning keeps the whole house up to applaud.
                const on = (shown > i + 0.55 || (wideAwake && t * 9 > i)) && !blackout ? 1 : 0;
                glow[i] += (on - glow[i]!) * (1 - Math.exp(-dt * (on ? 7 : 13)));
                lit.setX(i, clamp(glow[i]!));
                sum += glow[i]!;
                const g = glow[i]! * (0.92 + 0.08 * Math.sin(t * 9 + i));
                if (i < 9) tint.setRGB(mix(0.085, 1.35, g), mix(0.06, 0.66, g), mix(0.03, 0.12, g));
                else tint.setRGB(mix(0.12, 1.7, g), mix(0.03, 0.07, g), mix(0.02, 0.015, g));
                bars.setColorAt(i, tint);
            }
            lit.needsUpdate = true;
            bars.instanceColor!.needsUpdate = true;
            sum /= 15;
            glassMat.uniforms.t.value = t;
            glassMat.uniforms.rage.value = calm ? 0 : Math.max(heat, wideAwake * 0.7);
            // The sheets tell you your rights: from ten you may turn it down.
            const a = shown > 9.6 && !blackout ? 1 : 0,
                b = shown > 12.6 && !blackout ? 1 : 0;
            dropA += (a - dropA) * (1 - Math.exp(-dt * 8));
            dropB += (b - dropB) * (1 - Math.exp(-dt * 8));
            sheetA.visible = dropA > 0.01;
            sheetB.visible = dropB > 0.01;
            sheetA.scale.y = dropA;
            sheetB.scale.y = dropB;
            sheetA.rotation.x = -Math.sin(t * 1.3) * 0.025 - 0.02;
            sheetB.rotation.x = -Math.sin(t * 1.5 + 1) * 0.025 - 0.02;
            // 1.3 turns a second, and steady for people who asked for calm.
            sirenT += dt;
            const beam = siren * (calm ? 0.5 : Math.max(0, Math.sin(sirenT * TAU * 1.3)) ** 2);
            police.intensity = beam * 7;
            glassMat.uniforms.blue.value = beam;
            moon.intensity = mix(1.9, 1.5, sum);
            house.intensity = sum * 1.15;
            spill.uniforms.k.value = sum * 1.35 + 0.1 * off;
            porch.intensity = 11 * off * mix(1, 0.75, lobby);
            (plate.material as MeshBasicMaterial).color.setScalar(mix(0.05, 1.45, off));
            const f = 1 - Math.exp(-dt * 10);
            torchX += (toX - torchX) * f;
            torchZ += (toZ - torchZ) * f;
            torch.position.x = torchX;
            torch.position.z = torchZ;
            torch.visible = ctx.view().phase !== "lobby";
        }
    };
}
