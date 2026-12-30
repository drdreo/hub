/** Take c, "Vollgas": the count is a fat number that gets thrown around the table. Everything hits, nothing is subtle. */
import { BlendFunction, Effect, ToneMappingMode } from "postprocessing";
import {
    BufferAttribute,
    BufferGeometry,
    CanvasTexture,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DirectionalLight,
    Group,
    HemisphereLight,
    Mesh,
    MeshStandardMaterial,
    MeshToonMaterial,
    RingGeometry,
    ShaderMaterial,
    SphereGeometry,
    SRGBColorSpace,
    TetrahedronGeometry,
    Uniform,
    Vector2,
    Vector3
} from "three";
import type { LabOpts } from "../../src/labs/lab.ts";
import type { Act, Ctx, View } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import { Debris, Puffs, rand } from "./core/bits.ts";
import { HudState, makeHud } from "./core/hud.tsx";
import { makeProps } from "./core/props.ts";
import { sfx } from "./core/sfx.ts";
import {
    addScreenEffect,
    back,
    clamp,
    damp,
    danger,
    loadFont,
    mix,
    Show,
    smooth,
    type Beat
} from "./core/show.ts";
import { TurnDown } from "./core/turn.ts";
import { Letters, type Word } from "./core/type.ts";

const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z),
    C = (s: string) => new Color(s),
    INK = C("#1a1210"),
    CREAM = C("#fff1cf"),
    /** Calm, warm, hot, over: the two rays of the backdrop. */
    SKY = [
        [C("#36a7a0"), C("#5fc4b4")],
        [C("#f5b526"), C("#ffd05c")],
        [C("#f0641e"), C("#ff8b2b")],
        [C("#c4161c"), C("#e93423")]
    ] as const,
    /** Number colours for the same four. */
    FACE = ["#fff1cf", "#fff1cf", "#ffe14d", "#ffe14d"].map(C),
    SIDE = ["#d2361f", "#d2361f", "#8f1510", "#2a0d0b"].map(C);

/** Print dots, a single comic impact frame, speed lines and a spin for the whole picture. */
class Comic extends Effect {
    constructor() {
        super(
            "Comic",
            `uniform float roll,zoom,lines,impact,seed,tilt;uniform vec2 at;
float h1(float n){return fract(sin(n*91.7)*4375.5);}
void mainImage(const in vec4 inputColor,const in vec2 uv,out vec4 outputColor){
  vec2 asp=vec2(aspect,1.);vec2 q=(uv-.5)*asp;float cr=cos(roll+tilt),sr=sin(roll+tilt);
  q=mat2(cr,-sr,sr,cr)*q/(1.+abs(sin(roll))*.75+abs(tilt)*1.2);vec2 s=q/asp+.5;
  vec3 c=texture2D(inputBuffer,s).rgb;
  if(zoom>.001){vec2 dir=(s-at)*zoom*.55;float j=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));c=vec3(0.);for(int i=0;i<8;i++)c+=texture2D(inputBuffer,s-dir*(float(i)+j)*.125).rgb;c/=8.;}
  vec2 d=(uv-at)*asp;float a=atan(d.y,d.x),r=length(d);
  if(lines>.001){
    float k=floor(a*22.+seed);float f=abs(fract(a*22.+seed)-.5)*2.;
    float len=mix(.95,.42,lines)+h1(k+seed)*.4;
    float on=step(.45,h1(k*1.7+seed))*smoothstep(len,len+.35,r)*smoothstep(1.-smoothstep(len,1.3,r)*.95,1.,f+.12);
    c=mix(c,vec3(1.,.95,.78),on*min(1.,lines*1.4));
  }
  // Cheap print: dots grow in the shadows.
  float l=dot(c,vec3(.3,.59,.11));vec2 g=mat2(.707,-.707,.707,.707)*uv*resolution/max(5.,resolution.y/130.);
  float dot_=length(fract(g)-.5);float sz=(1.-smoothstep(.02,.34,l))*.52;
  c=mix(c,c*.52,(1.-smoothstep(sz-.09,sz+.02,dot_))*.75);
  if(impact>.001){
    float ink=smoothstep(.2,.3,l);vec3 hot=mix(vec3(.02,.005,.005),vec3(1.,.72,.04),ink);
    c=mix(c,hot,impact);
  }
  outputColor=vec4(c,1.);
}`,
            {
                blendFunction: BlendFunction.SRC,
                uniforms: new Map<string, Uniform<unknown>>([
                    ...["roll", "zoom", "lines", "impact", "seed", "tilt"].map(
                        n => [n, new Uniform(0)] as [string, Uniform]
                    ),
                    ["at", new Uniform(new Vector2(0.5, 0.5))]
                ])
            }
        );
    }
    set(n: string, x: number) {
        this.uniforms.get(n)!.value = x;
    }
}

function tableTop(size: number) {
    const c = Object.assign(document.createElement("canvas"), { width: size, height: size }),
        g = c.getContext("2d")!,
        m = size / 2,
        disc = (r: number, f: string) => {
            g.fillStyle = f;
            g.beginPath();
            g.arc(m, m, r * m, 0, 7);
            g.fill();
        };
    disc(1, "#1a1210");
    const n = 44;
    for (let ring = 0; ring < 2; ring++)
        for (let i = 0; i < n; i++) {
            if ((i + ring) % 2) continue;
            g.fillStyle = "#fff1cf";
            g.beginPath();
            g.arc(m, m, (1 - ring * 0.055) * m, (i / n) * 6.2832, ((i + 1) / n) * 6.2832);
            g.arc(m, m, (0.945 - ring * 0.055) * m, ((i + 1) / n) * 6.2832, (i / n) * 6.2832, true);
            g.fill();
        }
    disc(0.885, "#1a1210");
    disc(0.87, "#2458c9");
    disc(0.55, "#1a1210");
    disc(0.538, "#fff1cf");
    disc(0.51, "#2f6be0");
    g.save();
    g.translate(m, m);
    g.fillStyle = "#3a78ee";
    for (let i = 0; i < 12; i++) {
        g.rotate(Math.PI / 6);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(-0.065 * m, -0.51 * m);
        g.lineTo(0.065 * m, -0.51 * m);
        g.fill();
    }
    g.restore();
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
}

export function takeGas(): LabOpts {
    const show = new Show(),
        hud = new HudState(),
        props = makeProps({ chipR: 3.6 }),
        turn = new TurnDown(show, { turns: 2, teeth: 14, inner: 1.7, outer: 7.4 }),
        comic = new Comic(),
        letters = new Letters('"Bowlby One", Impact, sans-serif');
    let ctx: Ctx,
        table: Group,
        back_: ShaderMaterial,
        coins: Debris,
        splinters: Debris,
        dust: Puffs,
        crank: Group,
        arm: Group,
        sun: DirectionalLight,
        sky: HemisphereLight;
    let number: Word | null = null,
        words: Word[] = [];
    const N = {
        count: 0,
        shown: -1,
        heat: 0,
        /** The number's own body. */ y: 0,
        vy: 0,
        sx: 1,
        sy: 1,
        lean: 0,
        big: 1,
        own: false,
        lines: 0,
        sag: 0,
        vsag: 0,
        spin: 0,
        crank: 0,
        party: 0,
        wait: false
    };
    /** Faces the camera without tipping over completely. */
    const TILT = -0.42;
    const heatOf = (n: number) => (n < 10 ? (n / 10) * 0.7 : 1 + (n - 10) * 0.4);

    const paint = (w: Word, h = N.heat) => {
        const i = clamp(Math.floor(h), 0, 2),
            k = clamp(h - i);
        w.recolor(
            FACE[i]!.clone().lerp(FACE[i + 1]!, k),
            h > 1 ? C("#ff9d1f") : C("#ffd98a"),
            INK,
            SIDE[i]!.clone().lerp(SIDE[i + 1]!, k)
        );
    };
    const size = (n: number) => (n < 10 ? 1.6 + n * 0.02 : 1.85 + (n - 10) * 0.19);
    const setNumber = (n: number) => {
        if (n === N.shown && number) return;
        number?.remove();
        N.shown = n;
        number = letters.word(ctx.stage.scene, String(n), {
            size: 1,
            face: "#fff1cf",
            line: "#1a1210",
            side: "#d2361f",
            depth: 0.5
        });
        number.group.rotation.x = TILT;
        paint(number, heatOf(n));
        hud.count.value = n;
    };
    const settleAt = (n: number) => {
        N.count = n;
        N.big = size(n);
    };
    const clearWords = () => {
        for (const w of words) w.remove();
        words = [];
    };
    /** Width of the table in the picture: words must fit on a phone. */
    const roomFor = () => (ctx.stage.camera.aspect < 0.8 ? 10.4 : 11.8);
    /** A word that comes down letter by letter. Returns when the last one has hit. */
    const slam = async (
        b: Beat,
        text: string,
        o: {
            y: number;
            z: number;
            face?: string;
            face2?: string;
            side?: string;
            max?: number;
            gap?: number;
            hit?: number;
            tilt?: number;
            x?: number;
        }
    ) => {
        const w = letters.word(ctx.stage.scene, text, {
            size: 1,
            face: o.face ?? "#fff1cf",
            face2: o.face2,
            line: "#1a1210",
            side: o.side ?? "#c4161c",
            depth: 0.45
        });
        words.push(w);
        const s = Math.min(o.max ?? 2, roomFor() / w.width);
        w.group.scale.setScalar(s);
        w.group.position.set(o.x ?? 0, o.y, o.z);
        w.group.rotation.set(TILT, 0, o.tilt ?? 0);
        for (const g of w.glyphs) g.mesh.visible = false;
        const gap = o.gap ?? 55;
        await Promise.all(
            w.glyphs.map(async ({ mesh }, i) => {
                await b.wait(1 + i * gap);
                mesh.visible = true;
                await b.tween(
                    95,
                    k => {
                        mesh.position.y = (1 - k) * 5;
                        mesh.scale.y = 1 + (1 - k) * 1.6;
                        mesh.rotation.z = (1 - k) * (i % 2 ? 0.5 : -0.5);
                    },
                    ease.in
                );
                sfx.tok(0.55 + i * 0.05, 0.35);
                N.vsag -= (o.hit ?? 1) * 0.9;
                await b.tween(
                    190,
                    k => {
                        mesh.scale.y = 1 - 0.38 * Math.sin(Math.PI * Math.min(1, k * 1.3)) * (1 - k);
                        mesh.scale.x = 1 + 0.22 * Math.sin(Math.PI * k) * (1 - k);
                        mesh.rotation.z = Math.sin(k * 12) * 0.12 * (1 - k) + (i % 2 ? 0.03 : -0.03);
                    },
                    ease.linear
                );
            })
        );
        return w;
    };
    const drop = (b: Beat, w: Word, ms = 260) =>
        b
            .tween(
                ms,
                k => {
                    w.group.scale.multiplyScalar(1 - k * 0.25);
                    w.group.position.y += k * 0.12;
                    w.group.rotation.z += k * 0.05;
                },
                ease.in
            )
            .then(() => {
                w.remove();
                words = words.filter(x => x !== w);
            });
    const boom = (at: Vector3, n: number, power = 1) => {
        for (let i = 0; i < (show.low ? n * 0.5 : n); i++) {
            const a = rand(0, 6.28);
            splinters.add(
                at,
                v3(Math.cos(a) * rand(2, 9), rand(4, 13), Math.sin(a) * rand(2, 9)).multiplyScalar(
                    power
                ),
                {
                    size: new Vector3(rand(0.4, 1.5), rand(0.3, 0.9), rand(0.3, 1)),
                    color: [CREAM, C("#ffe14d"), C("#d2361f"), INK][i % 4]!,
                    life: rand(0.9, 1.9)
                }
            );
        }
    };
    const jackpot = (at: Vector3, n: number, color: Color, up = 1) => {
        for (let i = 0; i < n; i++)
            coins.add(at, v3(rand(-4.5, 4.5), rand(8, 15) * up, rand(-4.5, 4.5)), {
                flat: true,
                color: i % 3 ? C("#ffc93c") : color,
                life: rand(2.2, 3.4),
                size: rand(0.9, 1.25)
            });
    };
    const ring = (at: Vector3, n = 26, speed = 9) => {
        for (let i = 0; i < n; i++) {
            const a = (i / n) * 6.283;
            dust.add(at, v3(Math.cos(a) * speed, 0.6, Math.sin(a) * speed), {
                size: 0.24,
                grow: 1.6,
                life: 0.5,
                alpha: 0.75,
                drag: 5,
                rise: 0.2
            });
        }
    };
    /** One black and yellow frame. Never more often than the flash rule allows. */
    const impact = (b: Beat, ms: number) => {
        if (!show.mayFlash()) return b.stop(show.calm ? 40 : ms);
        comic.set("impact", 1);
        return b.stop(ms).then(() => comic.set("impact", 0));
    };
    const aim = (p: Vector3) => {
        const s = p.clone().project(ctx.stage.camera);
        (comic.uniforms.get("at")!.value as Vector2).set(
            clamp(s.x * 0.5 + 0.5),
            clamp(s.y * 0.5 + 0.5)
        );
    };
    const zoom = (b: Beat, k0: number, ms: number) =>
        show.calm ? undefined : void b.tween(ms, k => comic.set("zoom", k0 * (1 - k)), ease.out);
    const home = (ms: number) => {
        const k = smooth(0.25, 1, danger(N.count)),
            s = back(ctx, {
                pos: v3(0, 10 - k * 1.6, 13 - k * 1.6),
                look: v3(0, 0.1, 1.4 - k * 0.5),
                fov: 42
            });
        if (ms) void ctx.rig.setHome(s, ms);
        else {
            ctx.rig.home = s;
            void ctx.rig.release(1);
            ctx.rig.snap(s);
        }
    };
    const reset = (v: View) => {
        show.reset();
        turn.reset();
        clearWords();
        coins.clear();
        splinters.clear();
        dust.clear();
        Object.assign(N, {
            y: 0,
            vy: 0,
            sx: 1,
            sy: 1,
            lean: 0,
            own: false,
            lines: 0,
            sag: 0,
            vsag: 0,
            crank: 0,
            party: 0,
            wait: false
        });
        for (const n of ["roll", "zoom", "lines", "impact", "tilt"]) comic.set(n, 0);
        settleAt(v.phase === "playing" ? v.total : 0);
        N.shown = -1;
        setNumber(N.count);
        if (v.phase !== "playing") number!.group.visible = false;
        N.heat = heatOf(N.count);
        home(0);
        hud.say(null);
    };

    const world: Act = {
        name: "gas-world",
        async init(c) {
            ctx = c;
            show.init(c);
            await loadFont("Bowlby One", "", "0123456789 ÜÄÖ!");
            const { scene } = c.stage,
                low = show.low;
            // Print colours, not film colours.
            c.stage.tone.mode = ToneMappingMode.NEUTRAL;
            sun = new DirectionalLight("#ffffff", 2.4);
            sun.position.set(-4, 11, 5);
            sun.castShadow = true;
            sun.shadow.mapSize.setScalar(low ? 1024 : 2048);
            sun.shadow.bias = -0.0005;
            sun.shadow.normalBias = 0.03;
            Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, far: 32 });
            sky = new HemisphereLight("#ffffff", "#c98b5a", 1.5);
            scene.add(sun, sky);

            // The backdrop is one triangle behind everything: circus rays from the middle of the table.
            const tri = new BufferGeometry();
            tri.setAttribute(
                "position",
                new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)
            );
            back_ = new ShaderMaterial({
                depthTest: false,
                depthWrite: false,
                uniforms: {
                    a: { value: C("#fff") },
                    b: { value: C("#fff") },
                    spin: { value: 0 },
                    at: { value: new Vector2(0.5, 0.5) },
                    aspect: { value: 1 }
                },
                vertexShader:
                    "varying vec2 u;void main(){u=position.xy*.5+.5;gl_Position=vec4(position.xy,1.,1.);}",
                fragmentShader: `uniform vec3 a,b;uniform float spin,aspect;uniform vec2 at;varying vec2 u;void main(){vec2 d=(u-at)*vec2(aspect,1.);
float n=fract((atan(d.y,d.x)+spin)/6.28318*13.);float w=fwidth(n)*.7;float k=smoothstep(.25-w,.25+w,abs(n-.5));
if(w>.2)k=.5;gl_FragColor=vec4(mix(a,b,k),1.);}`
            });
            const sheet = new Mesh(tri, back_);
            sheet.frustumCulled = false;
            sheet.renderOrder = -10;
            scene.add(sheet);

            table = new Group();
            const top = new Mesh(
                new CircleGeometry(5, 96).rotateX(-Math.PI / 2),
                new MeshStandardMaterial({ map: tableTop(low ? 1024 : 2048), roughness: 0.45 })
            );
            top.receiveShadow = true;
            const steps = new CanvasTexture(
                (() => {
                    const c = Object.assign(document.createElement("canvas"), { width: 3, height: 1 }),
                        g = c.getContext("2d")!;
                    ["#777", "#bbb", "#fff"].forEach(
                        (f, i) => ((g.fillStyle = f), g.fillRect(i, 0, 1, 1))
                    );
                    return c;
                })()
            );
            const edge = new Mesh(
                new CylinderGeometry(5, 4.6, 0.8, 96, 1, true),
                new MeshToonMaterial({ color: "#d2361f", gradientMap: steps })
            );
            edge.position.y = -0.4;
            const lip = new Mesh(
                new CylinderGeometry(5.06, 5.06, 0.16, 96, 1, true),
                new MeshToonMaterial({ color: "#1a1210" })
            );
            lip.position.y = -0.07;
            const foot = new Mesh(
                new CylinderGeometry(1.2, 2.1, 5, 40),
                new MeshToonMaterial({ color: "#8f1510", gradientMap: steps })
            );
            foot.position.y = -3.2;
            table.add(top, edge, lip, foot);
            scene.add(table);

            // The crank. It is far too big for the job.
            crank = new Group();
            arm = new Group();
            const red = new MeshStandardMaterial({ color: "#e2291b", roughness: 0.25 }),
                steel = new MeshStandardMaterial({ color: "#ffe9b8", roughness: 0.4 }),
                black = new MeshStandardMaterial({ color: "#1a1210", roughness: 0.4 });
            const bar = new Mesh(
                    new CylinderGeometry(0.2, 0.26, 5.1, 24).rotateZ(Math.PI / 2).translate(3.15, 0, 0),
                    steel
                ),
                post = new Mesh(
                    new CylinderGeometry(0.16, 0.16, 1.1, 20).translate(5.6, 0.5, 0),
                    black
                ),
                knob = new Mesh(new SphereGeometry(0.56, 32, 24).translate(5.6, 1.25, 0), red),
                hub = new Mesh(
                    new RingGeometry(0.72, 1.05, 48).rotateX(-Math.PI / 2).translate(0, 0.22, 0),
                    red
                ),
                hubSide = new Mesh(new CylinderGeometry(1.05, 1.05, 0.44, 48, 1, true), red);
            for (const m of [bar, post, knob, hub, hubSide]) {
                m.castShadow = true;
                arm.add(m);
            }
            crank.add(arm);
            crank.position.y = 0.24;
            scene.add(crank);

            coins = new Debris(
                scene,
                new CylinderGeometry(0.23, 0.23, 0.07, 20),
                new MeshStandardMaterial({ color: "#fff", roughness: 0.25, metalness: 0.15 }),
                low ? 60 : 140,
                0.04
            );
            splinters = new Debris(
                scene,
                new TetrahedronGeometry(0.24),
                new MeshToonMaterial({ color: "#fff" }),
                low ? 60 : 130,
                0.1
            );
            dust = new Puffs(scene, low ? 90 : 200, "#fff6df");
            addScreenEffect(c, comic);
        },
        sync: reset
    };

    const drama: Act = {
        name: "gas",
        init() {
            turn.init();
            turn.onClack = (i, k) => {
                // Every tooth knocks one off the number.
                const from = N.count,
                    n = Math.round(from * (1 - (k >= 1 ? 1 : i / 14)));
                setNumber(turn.p <= 0 ? from : n);
                N.sy = 0.72;
                N.sx = 1.16;
                N.vsag -= 0.7;
                if (!show.calm) ctx.rig.punch(v3(rand(-0.1, 0.1), -0.12, 0));
                const a = arm.rotation.y;
                for (let j = 0; j < 4; j++)
                    dust.add(
                        v3(Math.cos(a) * 5.6, 0.3, -Math.sin(a) * 5.6),
                        v3(rand(-2, 2), 1, rand(-2, 2)),
                        { size: 0.16, life: 0.35, alpha: 0.7 }
                    );
            };
        },
        signal: (from, kind, data) => turn.signal(from, kind, data),
        on: {
            started: () =>
                show.run(async b => {
                    clearWords();
                    settleAt(0);
                    setNumber(0);
                    number!.group.visible = true;
                    N.y = 7;
                    N.vy = 0;
                    home(500);
                    await b.wait(650);
                }),
            settled: e =>
                show.run(async b => {
                    if (!e.counted) {
                        if (e.before === 15) {
                            // The luckiest thing that can happen at this table.
                            N.own = true;
                            sfx.ping(1.2);
                            aim(v3(0, 0.5, 0));
                            await b.stop(show.calm ? 40 : 110);
                            jackpot(v3(0, 0.6, 0), show.low ? 14 : 30, C("#27c98a"), 0.9);
                            void b
                                .tween(
                                    620,
                                    k => {
                                        N.y = Math.sin(Math.PI * k) * 2.6;
                                        N.lean = k * Math.PI * 2 * (show.calm ? 0 : 1);
                                    },
                                    ease.linear
                                )
                                .then(() => {
                                    N.lean = 0;
                                    N.own = false;
                                    N.vsag -= 3;
                                    N.sy = 0.6;
                                    N.sx = 1.3;
                                    sfx.thud(0.5);
                                    ring(v3(0, 0.1, -1.4));
                                });
                            const w = await slam(b, "MASSL!", {
                                y: 0.55,
                                z: 3,
                                face: "#f2ffd8",
                                face2: "#52e08f",
                                side: "#0b6b45",
                                max: 1.75,
                                gap: 40
                            });
                            void b.wait(650).then(() => drop(b, w));
                            await b.wait(240);
                        } else {
                            N.sy = 1.18;
                            await b.wait(60);
                        }
                        return;
                    }
                    const high = e.bust || e.total >= 10,
                        hit = v3(0, 0.6, -1.5);
                    // The die's value flies up and hits the number in the face.
                    const plus = letters.word(ctx.stage.scene, `+${e.die}`, {
                        size: 1,
                        face: "#fff1cf",
                        line: "#1a1210",
                        side: "#1a1210",
                        depth: 0.3
                    });
                    words.push(plus);
                    const s0 = high ? 1.3 : 0.95;
                    await b.tween(
                        high ? 230 : 120,
                        k => {
                            plus.group.position.set(
                                0,
                                0.7 + Math.sin(k * 2.4) * (high ? 2.4 : 1.1),
                                0.3 - 1.7 * k * k
                            );
                            plus.group.rotation.set(TILT, 0, (1 - k) * 0.4);
                            plus.group.scale.set(s0 * (1 - 0.35 * k), s0 * (1 + 0.5 * k * k), s0);
                        },
                        ease.linear
                    );
                    plus.remove();
                    words = words.filter(w => w !== plus);
                    settleAt(e.bust ? 15 : e.total);
                    setNumber(e.total);
                    const force = danger(Math.min(15, e.total));
                    N.sy = high ? 0.42 : 0.72;
                    N.sx = high ? 1.5 : 1.16;
                    N.vsag -= 1 + force * 5;
                    boom(hit, high ? 8 + Math.round(force * 18) : 3, 0.5 + force * 0.4);
                    sfx.thud(0.3 + force * 0.6);
                    if (!show.calm) ctx.rig.punch(v3(0, -0.12 - force * 0.55, 0.1));
                    if (!high) return;
                    aim(hit);
                    if (e.bust) {
                        // It is too much. Everybody sees it is too much. It takes a moment to blow.
                        N.own = true;
                        N.lines = 1;
                        zoom(b, 0.5, 260);
                        await b.stop(show.calm ? 60 : 120);
                        void ctx.rig.to(
                            back(ctx, { pos: v3(0, 5.8, 9.4), look: v3(0, 0.9, -0.5), fov: 40 }),
                            380,
                            ease.out
                        );
                        await b.tween(
                            430,
                            k => {
                                const j = show.calm ? 0 : Math.sin(k * 70) * k * 0.09;
                                N.big = size(15) * (1 + k * 0.42);
                                N.sx = 1 + k * 0.12 + j;
                                N.sy = 1 + k * 0.1 - j;
                                N.lean = j * 0.8;
                            },
                            ease.in
                        );
                        return;
                    }
                    zoom(b, 0.12 + force * 0.3, 220);
                    ring(v3(0, 0.1, -1.4), 18, 6 + force * 6);
                    home(420);
                    await b.stop(show.calm ? 20 : 40 + force * 70);
                    if (e.total === 15) {
                        sfx.bang(0.5);
                        const w = await slam(b, "HAARGENAU!", {
                            y: 0.55,
                            z: 2.7,
                            face: "#fff1cf",
                            face2: "#ffd34d",
                            max: 1.5,
                            gap: 32,
                            side: "#1a1210"
                        });
                        void b.wait(800).then(() => drop(b, w));
                        await b.wait(330);
                    } else await b.wait(130);
                }),
            died: e =>
                show.run(async b => {
                    const p = props.pawns.get(e.id),
                        last = e.alive <= 1,
                        me = e.id === ctx.me(),
                        name = ctx.view().players.find(x => x.id === e.id)?.name ?? "",
                        at = v3(0, 1.5, -1.4),
                        lost = e.livesLost,
                        seat = ctx.seat(e.id);
                    N.own = true;
                    aim(at);
                    sfx.bang();
                    await impact(b, 105);
                    number!.group.visible = false;
                    boom(at, 80, 1.15);
                    boom(at, 30, 0.7);
                    ring(v3(0, 0.1, -1.4), 34, 14);
                    zoom(b, 0.9, 380);
                    N.vsag -= 9;
                    N.lines = 1;
                    if (!show.calm) ctx.rig.shake(0.7);
                    void ctx.rig.release(620, ease.out);
                    settleAt(0);
                    home(620);
                    if (p) {
                        p.busy = true;
                        // Punched off the table, into our face, down the glass.
                        const cam = ctx.stage.camera,
                            from = p.root.position.clone(),
                            fwd = new Vector3(),
                            spot = new Vector3(),
                            up = new Vector3(),
                            lean = me ? 0 : Math.sign(seat.pos.x) * 0.5,
                            yaw = p.root.rotation.y,
                            near = cam.aspect < 0.8 ? 7.6 : 4.6;
                        const pin = (dy: number, dist: number) => {
                            cam.getWorldDirection(fwd);
                            up.set(0, 1, 0).applyQuaternion(cam.quaternion);
                            const half = Math.tan((cam.fov * Math.PI) / 360) * dist;
                            spot.copy(cam.position)
                                .addScaledVector(fwd, dist)
                                .addScaledVector(up, half * dy)
                                .addScaledVector(
                                    v3(1, 0, 0).applyQuaternion(cam.quaternion),
                                    half * lean * Math.min(1, cam.aspect)
                                );
                        };
                        void (async () => {
                            await b.tween(
                                270,
                                k => {
                                    pin(0.1, near);
                                    p.root.position.lerpVectors(from, spot, k);
                                    p.root.rotation.set(-k * 7, yaw * (1 - k), k * 5);
                                    // Smear along the way.
                                    p.body.scale.set(
                                        1 - 0.35 * Math.sin(Math.PI * k),
                                        1 + 1.5 * Math.sin(Math.PI * k),
                                        1
                                    );
                                },
                                ease.in
                            );
                            sfx.thud(1);
                            sfx.tok(0.3, 0.8);
                            if (!show.calm) ctx.rig.shake(0.35);
                            N.vsag -= 1;
                            const stick = async (
                                ms: number,
                                a: number,
                                z: number,
                                squash: (k: number) => number
                            ) =>
                                b.tween(
                                    ms,
                                    k => {
                                        pin(mix(a, z, k), near);
                                        p.root.position.copy(spot);
                                        p.root.quaternion.copy(cam.quaternion);
                                        p.root.rotateZ(0.5 + (z !== a ? k * 0.25 : 0));
                                        const q = squash(k);
                                        p.body.position.y = -1;
                                        p.body.scale.set(1.15 + 0.55 * q, 1.05 + 0.3 * q, 0.22);
                                    },
                                    ease.linear
                                );
                            await stick(150, 0.1, 0.1, k => 1.4 * (1 - k) + 0.4);
                            await stick(120 + lost * 25, 0.1, 0.1, () => 0.4);
                            await stick(420, 0.1, -1.5, k => 0.4 * (1 - k)).then(() => {
                                p.root.position.copy(from);
                                p.root.rotation.set(0, yaw, 0);
                                p.body.scale.setScalar(1);
                                p.mat.color.lerp(C("#5a4a42"), 0.6);
                                props.layDown(p);
                                const y = p.body.position.y;
                                void b.tween(
                                    260,
                                    k => (p.body.position.y = y + (1 - k) * 5),
                                    ease.bounce
                                );
                            });
                        })();
                    }
                    void b.tween(700, k => (N.lines = 1 - k));
                    if (last) {
                        jackpot(seat.pos.clone().multiplyScalar(0.7).setY(0.3), 10, p?.color ?? CREAM);
                        for (let i = 0; i < lost; i++) {
                            const c = props.take(e.id);
                            if (c) c.mesh.visible = false;
                        }
                        await b.wait(620);
                        return;
                    }
                    const zv = await slam(b, "Z'VÜ!", {
                        y: 1.1,
                        z: -0.4,
                        face: "#ffe14d",
                        face2: "#ff7a1a",
                        side: "#1a1210",
                        max: 2.6,
                        gap: 45,
                        hit: 2
                    });
                    if (lost > 1) {
                        // Every hoarded life pays out. To nobody.
                        await b.wait(90);
                        void drop(b, zv, 160);
                        const from = seat.pos.clone().multiplyScalar(0.66).setY(0.3);
                        const line = slam(b, `${lost} LEBEN`, {
                            y: 2,
                            z: -1.2,
                            face: "#fff1cf",
                            face2: "#ffd34d",
                            side: "#c4161c",
                            max: 1.75,
                            gap: 34,
                            hit: 1.4
                        });
                        for (let i = 0; i < lost; i++) {
                            const c = props.take(e.id);
                            if (!c) break;
                            void b.wait(1 + i * 95).then(() => {
                                c.mesh.visible = false;
                                jackpot(
                                    c.home.clone().setY(0.2),
                                    show.low ? 3 : 7,
                                    p?.color ?? CREAM,
                                    0.75
                                );
                                sfx.ping(1 + i * 0.12, 0.18);
                            });
                        }
                        const w1 = await line;
                        const w2 = await slam(b, "FÜR NIX", {
                            y: 0.4,
                            z: 1.2,
                            face: "#ffe14d",
                            face2: "#ff7a1a",
                            side: "#1a1210",
                            max: 2.3,
                            gap: 48,
                            hit: 2.6
                        });
                        void from;
                        await b.wait(120 + lost * 45);
                        void drop(b, w1);
                        void drop(b, w2);
                    } else {
                        const c = props.take(e.id);
                        if (c) {
                            c.mesh.visible = false;
                            jackpot(c.home.clone().setY(0.2), 4, p?.color ?? CREAM, 0.6);
                        }
                        await b.wait(420);
                        void drop(b, zv);
                    }
                    hud.say({ big: me ? "You are out" : `${name} is out` });
                    hud.hush(b.wait(1100));
                    // A fresh, innocent zero.
                    setNumber(0);
                    number!.group.visible = true;
                    N.lean = 0;
                    N.y = 6;
                    N.vy = 0;
                    N.own = false;
                    turn.reset();
                    await b.wait(230);
                }),
            owed: e =>
                show.run(async b => {
                    N.own = true;
                    N.count = e.from;
                    const chip = props.take(e.id),
                        p = props.pawns.get(e.id);
                    aim(v3(0, 1, -1));
                    // Crank it down. The picture goes along for the ride.
                    void ctx.rig.to(
                        back(ctx, { pos: v3(0, 9.4, 10.8), look: v3(0, 0.2, 0.6), fov: 42 }),
                        500,
                        ease.out
                    );
                    await turn.finish(b, 720);
                    settleAt(0);
                    setNumber(0);
                    await b.stop(show.calm ? 30 : 80);
                    // The price, paid in public.
                    if (chip) {
                        const m = chip.mesh,
                            a = m.position.clone();
                        void b
                            .tween(
                                430,
                                k => {
                                    m.position.lerpVectors(a, v3(0, 3.4, 1.6), k);
                                    m.position.y += Math.sin(Math.PI * k) * 2;
                                    m.rotation.set(k * 24, 0, k * 8);
                                    m.scale.set(1 + k * 1.4, 1 + k, 1 + k * 1.4);
                                },
                                ease.out
                            )
                            .then(() => {
                                m.visible = false;
                                m.scale.setScalar(1);
                                boom(v3(0, 3.4, 1.6), 16, 0.8);
                                jackpot(v3(0, 3.4, 1.6), 5, p?.color ?? CREAM, 0.2);
                                sfx.ping(1.5, 0.2);
                            });
                    }
                    crankAway(b);
                    const w1 = slam(b, "OWE", {
                        y: 2.2,
                        z: -1.1,
                        face: "#fff1cf",
                        face2: "#bfe9dc",
                        side: "#0f5f5a",
                        max: 2.5,
                        gap: 60,
                        hit: 2
                    });
                    await b.wait(230);
                    number!.group.visible = false;
                    const w2 = await slam(b, "DRAHN", {
                        y: 0.5,
                        z: 1.5,
                        face: "#ffe14d",
                        face2: "#ffab1f",
                        side: "#0f5f5a",
                        max: 2.5,
                        gap: 50,
                        hit: 3
                    });
                    ring(v3(0, 0.1, 1.4), 30, 11);
                    zoom(b, 0.3, 240);
                    const top = await w1;
                    await b.stop(show.calm ? 20 : 60);
                    await b.wait(270);
                    // The words themselves get turned down.
                    await b.tween(
                        330,
                        k => {
                            for (const w of [top, w2]) {
                                w.group.rotation.y = k * 5;
                                w.group.scale.multiplyScalar(1 - k * 0.14);
                                w.group.position.y -= k * 0.06;
                            }
                        },
                        ease.in
                    );
                    top.remove();
                    w2.remove();
                    words = words.filter(w => w !== top && w !== w2);
                    number!.group.visible = true;
                    N.y = 2.5;
                    N.vy = 0;
                    N.own = false;
                    turn.reset();
                    home(500);
                    void ctx.rig.release(500);
                    await b.wait(110);
                }),
            over: e =>
                show.run(async b => {
                    N.own = true;
                    settleAt(0);
                    setNumber(0);
                    number!.group.visible = false;
                    const p = props.pawns.get(e.winner),
                        me = e.winner === ctx.me(),
                        name = ctx.view().players.find(x => x.id === e.winner)?.name ?? "";
                    if (!p) return;
                    p.busy = true;
                    const die = ctx.shared["die"] as Mesh | undefined;
                    if (die)
                        void b.tween(
                            420,
                            k => die.position.set(3.1 * k, 0.4 + Math.sin(Math.PI * k) * 2, 1.4 * k),
                            ease.linear
                        );
                    void ctx.rig.to(
                        back(ctx, { pos: v3(0, 5.2, 13.6), look: v3(0, 2.1, 0), fov: 42 }),
                        900,
                        ease.out
                    );
                    const from = p.root.position.clone();
                    // One jump, one landing.
                    await b.tween(
                        520,
                        k => {
                            p.root.position.lerpVectors(from, v3(0, 0.02, 0.4), k);
                            p.root.position.y = mix(from.y, 0.02, k) + Math.sin(Math.PI * k) * 4.6;
                            p.body.scale.set(
                                1 + 0.5 * k,
                                1.5 - 0.1 * k + Math.sin(Math.PI * k) * 0.5,
                                1 + 0.5 * k
                            );
                            p.root.rotation.y = p.root.rotation.y * (1 - k) + k * 6.283;
                        },
                        ease.linear
                    );
                    aim(v3(0, 1, 0));
                    N.vsag -= 8;
                    N.party = 1;
                    sfx.thud(1);
                    ring(v3(0, 0.1, 0.4), 34, 13);
                    zoom(b, 0.6, 300);
                    jackpot(v3(0, 0.4, 0.4), show.low ? 24 : 60, p.color, 1.1);
                    void b.tween(
                        320,
                        k =>
                            p.body.scale.set(
                                1.5 + 0.5 * Math.sin(k * 9) * (1 - k),
                                1.5 - 0.7 * Math.sin(k * 9 + 0.6) * (1 - k),
                                1.5
                            ),
                        ease.linear
                    );
                    await b.stop(show.calm ? 20 : 90);
                    void slam(b, "G'WUNNA!", {
                        y: 3.6,
                        z: -1.6,
                        face: "#fff1cf",
                        face2: "#ffd34d",
                        side: "#c4161c",
                        max: 2.3,
                        gap: 70,
                        hit: 1.6
                    }).then(async w => {
                        for (let i = 0; i < 34; i++)
                            await b.tween(
                                200,
                                k => {
                                    for (const [j, g] of w.glyphs.entries())
                                        g.mesh.position.y =
                                            Math.max(0, Math.sin((i + k) * 1.35 - j * 0.7)) *
                                            0.34 *
                                            (show.calm ? 0 : 1);
                                },
                                ease.linear
                            );
                    });
                    hud.say({ big: me ? "You are the last one" : `${name} is the last one` });
                    void (async () => {
                        const t0 = ctx.clock.t;
                        for (let i = 0; i < 13; i++) {
                            await b.tween(
                                480,
                                k => {
                                    const h = Math.abs(Math.sin(Math.PI * k));
                                    p.root.position.y = 0.02 + h * 1.15;
                                    p.body.scale.set(1.5 - h * 0.18, 1.28 + h * 0.42, 1.5 - h * 0.18);
                                    p.root.rotation.y = (ctx.clock.t - t0) * 3;
                                },
                                ease.linear
                            );
                            N.vsag -= 1.6;
                            sfx.tok(0.5, 0.3);
                            jackpot(v3(rand(-3, 3), 0.3, rand(-2, 2)), show.low ? 4 : 9, p.color, 0.95);
                        }
                    })();
                    await b.wait(1500);
                })
        },
        update(dt, t) {
            if (!show.ready) return;
            show.update(dt);
            turn.update();
            const calm = show.calm ? 0 : 1,
                v = ctx.view();
            // Heat follows the count, and falls while somebody cranks.
            const heat = heatOf(N.count) * (1 - turn.p * 0.8);
            N.heat = damp(N.heat, N.party ? 1.2 : heat, turn.p > 0 ? 12 : 5, dt);
            const i = clamp(Math.floor(N.heat), 0, 2),
                // Teal turns yellow late and fast: halfway between them is mud.
                k = i ? clamp(N.heat - i) : smooth(0.62, 0.95, N.heat);
            (back_.uniforms["a"]!.value as Color).lerpColors(SKY[i]![0], SKY[i + 1]![0], k);
            (back_.uniforms["b"]!.value as Color).lerpColors(SKY[i]![1], SKY[i + 1]![1], k);
            N.spin += dt * (0.03 + N.heat * N.heat * 0.11 + N.party * 0.5) * (calm || 0.2);
            back_.uniforms["spin"]!.value = N.spin + turn.angle;
            back_.uniforms["aspect"]!.value = ctx.stage.camera.aspect;
            const mid = v3(0, 0, 0).project(ctx.stage.camera);
            (back_.uniforms["at"]!.value as Vector2).set(mid.x * 0.5 + 0.5, mid.y * 0.5 + 0.5);
            // The table is a trampoline.
            for (let s = 0; s < 2; s++) {
                N.vsag += (-N.sag * 260 - N.vsag * 13) * (dt / 2);
                N.sag += N.vsag * (dt / 2);
            }
            const sag = clamp(N.sag, -0.5, 0.3);
            table.position.y = sag;
            const hot = clamp((N.heat - 1.3) / 1.7);
            props.lift = () =>
                sag +
                Math.max(0, -N.vsag * 0.02) +
                (calm ? Math.max(0, Math.sin(t * 24)) * hot * 0.06 : 0);
            props.rattle = hot * 0.05 * calm;
            // The number: a lump of rubber with opinions.
            if (number) {
                if (!N.own) {
                    N.big = damp(N.big, size(N.count) * (1 - turn.p * 0.35), 10, dt);
                    if (N.y > 0 || N.vy > 0) {
                        N.vy -= 60 * dt;
                        N.y += N.vy * dt;
                        N.sy = Math.max(N.sy, 1 + Math.min(0.5, -N.vy * 0.03));
                        if (N.y <= 0) {
                            N.y = 0;
                            N.vy = 0;
                            N.sy = 0.55;
                            N.sx = 1.35;
                            N.vsag -= 3;
                            ring(v3(0, 0.1, -1.4), 16, 6);
                        }
                    }
                    N.lean = damp(N.lean, 0, 12, dt);
                }
                if (!(N.own && N.lean)) {
                    N.sx = damp(N.sx, 1, 9, dt);
                    N.sy = damp(N.sy, 1, 9, dt);
                }
                const wob = 1 + Math.sin(t * (7 + N.heat * 6)) * hot * 0.045 * calm;
                const g = number.group;
                g.position.set(Math.sin(t * 47) * hot * 0.035 * calm, 0.05 + sag + N.y, -1.35);
                g.rotation.z =
                    Math.sin(t * 3.1) * 0.03 * calm + Math.sin(t * 39) * hot * 0.018 * calm + N.lean;
                g.scale.set(N.big * N.sx * wob, (N.big * N.sy) / wob, N.big);
            }
            // The crank drops in when it may be used and leaves when not.
            const may =
                !N.wait &&
                v.phase === "playing" &&
                (turn.turning || (v.total >= 10 && v.total <= 15 && !v.choosing));
            N.crank = damp(N.crank, may ? 1 : 0, 9, dt);
            crank.visible = N.crank > 0.02;
            crank.position.y = 0.24 + sag + (1 - N.crank) * 7;
            crank.scale.setScalar(0.5 + 0.5 * N.crank);
            arm.rotation.y =
                -0.85 +
                turn.angle +
                (turn.open && !turn.grabbed ? Math.max(0, Math.sin(t * 2.6)) ** 6 * 0.14 * calm : 0);
            const ride = turn.p > 0 && turn.p < 1 ? Math.sin(turn.p * Math.PI) : 0;
            comic.set("tilt", ride * 0.2 * calm);
            comic.set("lines", Math.max(N.lines, hot * 0.32, ride * 0.55) * (calm || 0.3));
            comic.set("seed", Math.floor(t * 12) * 0.37 * calm);
            hud.mood.value = Math.round(clamp(N.heat / 3) * 20) / 20;
            const h = ctx.stage.renderer.domElement.height;
            dust.update(dt, h);
            coins.update(dt);
            splinters.update(dt);
        }
    };
    const crankAway = (b: Beat) => {
        N.wait = true;
        void b.wait(1500).then(() => (N.wait = false));
    };
    return {
        world,
        seats: props.act,
        extra: [drama],
        hud: makeHud(hud, {
            owe: "OWE DRAHN",
            hint: "or crank the red knob, twice round",
            number: false,
            css: `.dh{--ink:#1a1210;--font:"Bowlby One",Impact,sans-serif;--r:8px;--pip:2px;--off:rgba(26,18,16,.28);--numfont:400 90px/.8 "Bowlby One";font-weight:400;font-size:15px}
.dh .who>div{background:#fff1cf;border:3px solid #1a1210;box-shadow:3px 3px 0 #1a1210;padding:5px 7px 6px}.dh .who>div.on{background:#ffe14d;transform:translateY(5px) scale(1.06)}
.dh .who i u{height:9px;border:1.5px solid #1a1210}.dh .who .dead{opacity:.6}
.dh .do button{background:#fff1cf;border:4px solid #1a1210;box-shadow:4px 5px 0 #1a1210;border-radius:12px;font-size:22px;flex:1 1 130px;max-width:230px;min-height:70px;padding:0 10px}
.dh .do button small{font:600 13px system-ui,sans-serif;opacity:.85}
.dh .do button:active:not(:disabled){transform:translate(3px,4px);box-shadow:1px 1px 0 #1a1210}.dh .do button:disabled{opacity:.5}
.dh .do .owe:not(:disabled){background:#e2291b;color:#fff1cf}.dh .do .pick{background:var(--c);color:#1a1210;flex-basis:90px;font-size:18px}
.dh .cap{font-size:26px;bottom:116px;color:#fff1cf;-webkit-text-stroke:7px #1a1210;paint-order:stroke fill}
.dh .hint{bottom:104px;font:700 15px system-ui,sans-serif;color:#1a1210}.dh .hint{background:#fff1cf;border:3px solid #1a1210;border-radius:99px;width:max-content;left:50%!important;transform:translateX(-50%);padding:6px 14px;opacity:1}
@media (max-width:699px){.dh .do .owe{font-size:19px;white-space:nowrap}}
@media (min-width:700px){.dh .hint{left:auto!important;right:22px;transform:none;width:176px;border-radius:12px;bottom:112px!important}}`
        })
    };
}
