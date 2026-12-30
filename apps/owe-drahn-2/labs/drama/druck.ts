/** Take a, "Überdruck": the table is a pressure gauge, its rim is the valve, and the picture is the glass in front. */
import { BlendFunction, Effect } from "postprocessing";
import {
    AmbientLight,
    BoxGeometry,
    CanvasTexture,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DirectionalLight,
    Group,
    HemisphereLight,
    Mesh,
    MeshStandardMaterial,
    PointLight,
    RingGeometry,
    SRGBColorSpace,
    Shape,
    ExtrudeGeometry,
    TorusGeometry,
    Uniform,
    Vector2,
    Vector3,
    type BufferAttribute
} from "three";
import type { LabOpts } from "../../src/labs/lab.ts";
import type { Act, Ctx, View } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import { Debris, Puffs, rand } from "./core/bits.ts";
import { HudState, makeHud } from "./core/hud.tsx";
import { makeProps, type Pawn } from "./core/props.ts";
import { sfx } from "./core/sfx.ts";
import {
    addScreenEffect,
    back,
    clamp,
    damp,
    danger,
    loadFont,
    makeLift,
    mix,
    Show,
    smooth,
    type Beat
} from "./core/show.ts";
import { TurnDown } from "./core/turn.ts";

const R = 5,
    COLD = new Color("#7d9a90"),
    HOT = new Color("#8e2a12"),
    v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** The pane of glass between us and the gauge. */
class Glass extends Effect {
    constructor() {
        super(
            "Glass",
            `uniform float p,heat,crack,burst,flash,time,vent,shock;uniform vec2 hit;
vec2 h2(vec2 q){q=vec2(dot(q,vec2(127.1,311.7)),dot(q,vec2(269.5,183.3)));return fract(sin(q)*43758.5453);}
// Broken glass: long splinters pointing at the hit. Returns distance to the nearest edge and the splinter's id.
vec3 shards(vec2 q){
  float r=length(q);vec2 g=vec2(log(r+.045)*1.25+4.,atan(q.y,q.x)/6.28318*13.);
  vec2 i=floor(g),f=fract(g);float a=9.,b=9.;vec2 id=vec2(0.);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 c=i+vec2(x,y);c.y=mod(c.y,13.);vec2 o=h2(c)*.8+.1;vec2 d=vec2(x,y)+o-f;float l=dot(d,d);
    if(l<a){b=a;a=l;id=c;}else if(l<b)b=l;}
  return vec3(sqrt(b)-sqrt(a),h2(id+3.));
}
float n2(vec2 q){return sin(q.x*5.+sin(q.y*3.3+time*2.1))*sin(q.y*7.-time*6.+sin(q.x*4.));}
void mainImage(const in vec4 inputColor,const in vec2 uv,out vec4 outputColor){
  vec2 asp=vec2(aspect,1.)/max(1.,aspect);
  vec2 d=uv-.5;float r2=dot(d,d)*2.;
  // The glass swells towards us. A vent or a burst sucks it the other way.
  d*=1.-p*.34*(1.-r2)-shock*.3*(1.-r2)*(1.-r2);
  vec2 q=(uv-hit)*asp;
  float hz=p*p*smoothstep(.12,.5,length(q));
  d+=vec2(n2(uv*asp*3.),n2(uv*asp*3.7+9.))*(.0042*hz+.004*vent);
  vec2 s=d+.5;vec3 c;float edge=0.,lit=0.;
  if(burst>=0.){
    float k=burst;vec2 o=q/(1.+k*1.9);vec3 v=shards(o);
    float gap=k*(.55+.5*v.y);
    if(v.x>gap){
      vec2 kick=normalize(o+1e-4)*(.05+.22*v.z)*k+(v.yz-.5)*(.05+.3*k);
      s=hit+o/asp-kick/asp;lit=(v.y-.4)*.5*min(1.,k*8.)*(1.-k);edge=(1.-smoothstep(0.,.06,v.x-gap))*(1.-k);
    }
  }else if(crack>0.){
    vec3 v=shards(q);float reach=crack*(.16+.5*v.y);
    float px=fwidth(v.x);float w=1.-smoothstep(px*.5,px*(1.3+v.y),v.x);
    float on=w*smoothstep(reach,reach-.05,length(q)*.8)*step(.32,v.z);
    edge=on*.5;s+=(v.yz-.5)*.012*smoothstep(reach,reach-.05,length(q)*.8);
  }
  float ca=(p*p*.007+shock*.012+(burst>=0.?.01*(1.-burst):0.))*(r2+.15);
  vec2 cd=(s-.5)*ca*2.;
  c=vec3(texture2D(inputBuffer,s+cd).r,texture2D(inputBuffer,s).g,texture2D(inputBuffer,s-cd).b);
  // Heat: the light turns to embers and the edges cook.
  c*=mix(vec3(1.),vec3(1.16,.86,.62),heat);
  float rim=smoothstep(.34,1.,length(d*vec2(1.,.92))*1.5);
  c=mix(c,c*vec3(.62,.12,.04)+vec3(.035,.002,0.)*heat,rim*heat*.95);
  c+=lit+edge*vec3(.95,.97,1.);
  c=mix(c,vec3(1.,.93,.82)*1.5,flash);
  outputColor=vec4(c,1.);
}`,
            {
                blendFunction: BlendFunction.SRC,
                uniforms: new Map<string, Uniform<unknown>>([
                    ...["p", "heat", "crack", "flash", "vent", "shock"].map(
                        n => [n, new Uniform(0)] as [string, Uniform]
                    ),
                    ["burst", new Uniform(-1)],
                    ["time", new Uniform(0)],
                    ["hit", new Uniform(new Vector2(0.5, 0.5))]
                ])
            }
        );
    }
    set(n: string, x: number) {
        this.uniforms.get(n)!.value = x;
    }
    get(n: string) {
        return this.uniforms.get(n)!.value as number;
    }
}

/** Where a value sits on the dial, clockwise from the near side, in radians. */
const dial = (v: number) => Math.PI * (0.25 + (v / 15) * 1.5);

function face(size: number) {
    const c = Object.assign(document.createElement("canvas"), { width: size, height: size }),
        g = c.getContext("2d")!,
        m = size / 2,
        at = (v: number, r: number) =>
            [m - Math.sin(dial(v)) * r * m, m + Math.cos(dial(v)) * r * m] as const;
    g.fillStyle = "#efe5cd";
    g.fillRect(0, 0, size, size);
    const arc = (a: number, b: number, r: number, w: number, color: string) => {
        g.beginPath();
        g.arc(m, m, r * m, dial(a) + Math.PI / 2, dial(b) + Math.PI / 2);
        g.lineWidth = w * m;
        g.strokeStyle = color;
        g.stroke();
    };
    arc(10, 15, 0.705, 0.09, "#c9321c");
    arc(0, 15, 0.752, 0.008, "#231f1a");
    g.strokeStyle = g.fillStyle = "#231f1a";
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (let v = 0; v <= 15; v += 0.5) {
        const big = v % 1 === 0,
            [x0, y0] = at(v, 0.752),
            [x1, y1] = at(v, big ? 0.655 : 0.715);
        g.lineWidth = m * (big ? 0.013 : 0.005);
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.stroke();
        if (!big) continue;
        const [x, y] = at(v, 0.56);
        g.font = `600 ${m * (v % 5 === 0 ? 0.15 : 0.1)}px "Barlow Condensed", sans-serif`;
        g.fillStyle = v >= 10 ? "#b52a16" : "#231f1a";
        g.fillText(String(v), x, y);
    }
    g.fillStyle = "#231f1a";
    g.font = `600 ${m * 0.075}px "Barlow Condensed", sans-serif`;
    g.fillText("atü", m, m * 1.7);
    g.font = `500 ${m * 0.042}px "Barlow Condensed", sans-serif`;
    g.fillText("OWE DRAHN  ·  KL. 1,6", m, m * 1.775);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
}
/** Hairlines growing out of the hub. The grey level says how much pressure opens that bit. */
function cracks(size: number) {
    const c = Object.assign(document.createElement("canvas"), { width: size, height: size }),
        g = c.getContext("2d")!,
        m = size / 2;
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.fillStyle = "#000";
    g.fillRect(0, 0, size, size);
    g.lineCap = "round";
    g.globalCompositeOperation = "lighten";
    const walk = (x: number, y: number, a: number, from: number, len: number, depth: number) => {
        for (let i = 0; i < len; i++) {
            const k = i / len,
                open = from + (1 - from) * k,
                nx = x + Math.cos(a) * m * 0.04,
                ny = y + Math.sin(a) * m * 0.04;
            if (Math.hypot(nx - m, ny - m) > m * 0.97) return;
            g.strokeStyle = `rgb(${Math.round(255 * (1.02 - open * 0.92))},0,0)`;
            g.lineWidth = m * (0.0078 - depth * 0.0018) * (1 - k * 0.6);
            g.beginPath();
            g.moveTo(x, y);
            g.lineTo(nx, ny);
            g.stroke();
            x = nx;
            y = ny;
            a += rnd() < 0.45 ? (rnd() - 0.5) * 1.7 : 0;
            if (depth < 2 && rnd() < 0.2)
                walk(
                    x,
                    y,
                    a + (rnd() < 0.5 ? 1 : -1) * (0.5 + rnd() * 0.6),
                    Math.min(0.97, open + 0.06),
                    len * (0.35 + rnd() * 0.35),
                    depth + 1
                );
        }
    };
    for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + rnd() * 0.5;
        walk(
            m + Math.cos(a) * m * 0.14,
            m + Math.sin(a) * m * 0.14,
            a,
            0.05 + rnd() * 0.45,
            17 + rnd() * 12,
            0
        );
    }
    const t = new CanvasTexture(c);
    t.anisotropy = 8;
    return t;
}

export function takeDruck(): LabOpts {
    const show = new Show(),
        hud = new HudState(),
        props = makeProps({ chipR: 4.42 }),
        turn = new TurnDown(show, { turns: 1, teeth: 16, inner: 2.6, outer: 7.6 }),
        glass = new Glass();
    let table: Mesh<RingGeometry, MeshStandardMaterial>,
        wheel: Group,
        needle: Group,
        steam: Puffs,
        bolts: Debris,
        sun: DirectionalLight,
        sky: HemisphereLight,
        glow: PointLight,
        floorMat: MeshStandardMaterial,
        ctx: Ctx;
    const u = { bulge: { value: 0 }, open: { value: 0 }, ember: { value: 0 } };
    /** Pressure as felt, following the count, minus what the wheel has let out. */
    let P = 0,
        target = 0,
        /** Temporary swell on top, for hits. */ swell = 0,
        needleAt = 0,
        needleV = 0,
        count = 0,
        /** Beats that drive the needle or the pressure themselves. */ own = false,
        needleGone = false,
        venting = 0,
        jet = 0;

    const dieLift = makeLift();
    const settleAt = (total: number) => {
        count = total;
        target = danger(total);
    };
    const reset = (v: View) => {
        show.reset();
        turn.reset();
        own = needleGone = false;
        swell = venting = jet = 0;
        settleAt(v.phase === "playing" ? v.total : 0);
        P = target;
        needleAt = count;
        needleV = 0;
        needle.visible = true;
        steam.clear();
        bolts.clear();
        for (const n of ["crack", "flash", "vent", "shock"]) glass.set(n, 0);
        if (count === 15) glass.set("crack", 1);
        glass.set("burst", -1);
        hud.count.value = count;
        hud.say(null);
        home(0);
    };
    /** The camera leans in with the pressure. */
    const home = (ms: number) => {
        const k = smooth(0.25, 1, target);
        const shot = back(ctx, {
            pos: v3(0, 10.4 - k * 1.5, 12.7 - k * 2.1),
            look: v3(0, 0, 1.6 - k * 0.75),
            fov: 42
        });
        if (ms) void ctx.rig.setHome(shot, ms);
        else {
            ctx.rig.home = shot;
            void ctx.rig.release(1);
            ctx.rig.snap(shot);
        }
    };
    /** Steam forced out of the rim at an angle. */
    const leak = (a: number, power: number, up = 0.5) => {
        const out = v3(Math.cos(a), 0, Math.sin(a));
        steam.add(
            out.clone().multiplyScalar(5.35).setY(0.1),
            out.multiplyScalar(power * rand(7, 14)).setY(power * rand(1, 5) * up),
            {
                life: rand(0.45, 0.9),
                size: 0.16,
                grow: 5,
                drag: 4,
                alpha: 0.5
            }
        );
    };
    const cork = async (b: Beat, p: Pawn, wasted: number, last: boolean) => {
        // The dead one is the weakest part of the boiler: up it goes.
        p.busy = true;
        const s = ctx.seat(p.id),
            spin = 9 + wasted * 1.5;
        const land = v3(0.75, 0.42, -0.9);
        void b
            .tween(
                900 + wasted * 45,
                k => {
                    p.body.position.set(
                        land.x * k,
                        0.42 * k + Math.sin(Math.PI * k) * (9 + wasted),
                        land.z * k
                    );
                    p.body.rotation.set(
                        Math.sin(k * 3) * 0.4 * (1 - k),
                        0,
                        1.45 * k + (1 - k) * spin * k * 3
                    );
                    p.body.scale.set(
                        1 - 0.25 * Math.sin(Math.PI * Math.min(1, k * 3)),
                        1 + 0.6 * Math.exp(-k * 9),
                        1
                    );
                },
                x => (x < 0.5 ? 0.5 - 0.5 * (1 - x * 2) ** 1.7 : 0.5 + 0.5 * ((x - 0.5) * 2) ** 1.7)
            )
            .then(() => {
                sfx.thud(0.9);
                if (!show.calm) ctx.rig.shake(0.4);
                p.body.position.copy(land);
                p.down = true;
                p.mat.color.lerp(new Color("#3a322b"), 0.72);
                for (let i = 0; i < 10; i++)
                    steam.add(s.pos.clone().setY(-0.6), v3(rand(-3, 3), rand(0.2, 1), rand(-3, 3)), {
                        life: 0.7,
                        size: 0.25,
                        alpha: 0.35
                    });
            });
        if (last) return;
        // Every life it was saving comes back down on its head.
        const head = s.pos.clone().setY(0.1);
        for (let i = 0; i < wasted; i++) {
            const c = props.take(p.id);
            if (!c) break;
            const from = c.mesh.position.clone(),
                rest = head
                    .clone()
                    .add(v3(rand(-0.9, 0.9), 0, rand(-0.7, 0.5)).applyAxisAngle(v3(0, 1, 0), -s.angle)),
                delay = 60 * i,
                fall = 1050 + wasted * 45 + i * 120 - delay;
            void b
                .tween(
                    fall,
                    k => {
                        c.mesh.position.lerpVectors(from, rest, k);
                        c.mesh.position.y =
                            mix(from.y, rest.y, k) + Math.sin(Math.PI * k) * (8 + i * 0.5);
                        c.mesh.rotation.set(k * 19 + i, 0, k * 23);
                    },
                    ease.linear,
                    delay
                )
                .then(async () => {
                    sfx.tok(1 + i * 0.12);
                    const y = c.mesh.position.y,
                        x = c.mesh.position.clone(),
                        off = rest.clone().setLength(rest.length() + 0.9);
                    p.body.scale.y = 0.82;
                    void b.tween(160, k => (p.body.scale.y = 0.82 + 0.18 * k), ease.back);
                    await b.tween(
                        420,
                        k => {
                            c.mesh.position.lerpVectors(x, off, k);
                            c.mesh.position.y =
                                y + Math.sin(Math.PI * Math.min(1, k * 1.15)) * 0.8 - 0.75 * k * k;
                            c.mesh.rotation.set(k * 9, 0, k * 5);
                        },
                        ease.linear
                    );
                    c.mesh.rotation.set(0, 0, 0);
                });
        }
    };

    const world: Act = {
        name: "druck-world",
        async init(c) {
            ctx = c;
            show.init(c);
            await loadFont("Barlow Condensed", "500;600;700");
            const { scene } = c.stage,
                low = show.low;
            scene.background = COLD.clone();
            sun = new DirectionalLight("#fff4e0", 2.5);
            sun.position.set(-5, 11, 3);
            sun.castShadow = true;
            sun.shadow.mapSize.setScalar(low ? 1024 : 2048);
            sun.shadow.radius = 5;
            sun.shadow.bias = -0.0004;
            sun.shadow.normalBias = 0.03;
            Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, far: 30 });
            sky = new HemisphereLight("#eef6f2", "#8a8068", 1.5);
            glow = new PointLight("#ff5a1c", 0, 14, 1.6);
            glow.position.set(0, -1.1, 0);
            scene.add(sun, sky, new AmbientLight("#fff", 0.2), glow);

            const map = face(low ? 1024 : 2048),
                crackMap = cracks(low ? 1024 : 2048);
            const mat = new MeshStandardMaterial({ map, roughness: 0.32, metalness: 0 });
            mat.onBeforeCompile = s => {
                Object.assign(s.uniforms, u, { crackMap: { value: crackMap } });
                s.vertexShader = s.vertexShader
                    .replace(
                        "#include <common>",
                        "#include <common>\nuniform float bulge;varying vec2 vC;"
                    )
                    .replace(
                        "#include <beginnormal_vertex>",
                        `float qr=length(position.xz)/${R.toFixed(1)};float qh=1.-qr*qr;vC=uv;
vec3 objectNormal=normalize(vec3(4.*bulge*qh*position.x/${(R * R).toFixed(
                            1
                        )},1.,4.*bulge*qh*position.z/${(R * R).toFixed(1)}));`
                    )
                    .replace(
                        "#include <begin_vertex>",
                        "vec3 transformed=position+vec3(0.,bulge*qh*qh,0.);"
                    );
                s.fragmentShader = s.fragmentShader
                    .replace(
                        "#include <common>",
                        "#include <common>\nuniform float open,ember;uniform sampler2D crackMap;varying vec2 vC;"
                    )
                    .replace(
                        "#include <map_fragment>",
                        `#include <map_fragment>
float cm=texture2D(crackMap,vC).r;float birth=(1.02-cm)/.92;
float cr=step(.06,cm)*smoothstep(birth-.015,birth+.03,open);
diffuseColor.rgb*=1.-.4*ember*(1.-cr);diffuseColor.rgb*=1.-.95*cr;`
                    )
                    .replace(
                        "#include <emissivemap_fragment>",
                        `#include <emissivemap_fragment>
totalEmissiveRadiance+=vec3(1.25,.11,.0)*cr*ember;
totalEmissiveRadiance+=vec3(.55,.06,.0)*ember*ember*.35*smoothstep(.55,.0,length(vC-.5));`
                    );
            };
            const top = new RingGeometry(0.001, R, low ? 64 : 112, low ? 14 : 26);
            top.rotateX(-Math.PI / 2);
            table = new Mesh(top, mat);
            table.receiveShadow = true;
            const iron = new MeshStandardMaterial({
                    color: "#3b4643",
                    roughness: 0.55,
                    metalness: 0.35
                }),
                brass = new MeshStandardMaterial({
                    color: "#c79a4b",
                    roughness: 0.35,
                    metalness: 0.55
                });
            const pan = new Mesh(new CylinderGeometry(R + 0.02, R * 0.72, 0.9, 72, 1, true), iron);
            pan.position.y = -0.46;
            pan.castShadow = true;
            const bezel = new Mesh(new TorusGeometry(R + 0.02, 0.1, 12, 120), brass);
            bezel.rotation.x = Math.PI / 2;
            const pipe = new Mesh(new CylinderGeometry(1.1, 1.1, 7, 40), iron);
            pipe.position.y = -4.4;
            const flange = new Mesh(new CylinderGeometry(1.7, 1.7, 0.35, 40), brass);
            flange.position.y = -1.3;
            floorMat = new MeshStandardMaterial({ color: COLD, roughness: 1 });
            const floor = new Mesh(new CircleGeometry(60, 48), floorMat);
            floor.rotation.x = -Math.PI / 2;
            floor.position.y = -3.2;
            floor.receiveShadow = true;
            scene.add(table, pan, bezel, pipe, flange, floor);

            // The rim is a cast hand wheel, big enough for everyone.
            wheel = new Group();
            const ringGeo = new TorusGeometry(5.42, 0.24, 14, 240),
                p = ringGeo.getAttribute("position") as BufferAttribute;
            for (let i = 0; i < p.count; i++) {
                const x = p.getX(i),
                    y = p.getY(i),
                    a = Math.atan2(y, x),
                    k = 1 + 0.012 * Math.cos(a * 20);
                p.setXYZ(i, x * k, y * k, p.getZ(i) * 0.9);
            }
            ringGeo.computeVertexNormals();
            ringGeo.rotateX(Math.PI / 2);
            const paint = new MeshStandardMaterial({ color: "#c62c18", roughness: 0.3 }),
                ring = new Mesh(ringGeo, paint);
            ring.castShadow = ring.receiveShadow = true;
            wheel.add(ring);
            const mark = new MeshStandardMaterial({ color: "#fff3d8", roughness: 0.5 });
            for (let i = 0; i < 5; i++) {
                const a = (i / 5) * Math.PI * 2 + 0.31;
                const lug = new Mesh(new CylinderGeometry(0.17, 0.2, 0.52, 20), i ? paint : mark);
                lug.position.set(Math.cos(a) * 5.42, 0.32, Math.sin(a) * 5.42);
                lug.castShadow = true;
                const knob = new Mesh(new CylinderGeometry(0.25, 0.25, 0.12, 24), i ? brass : mark);
                knob.position.copy(lug.position).setY(0.6);
                knob.castShadow = true;
                wheel.add(lug, knob);
            }
            // White arrows stamped into the paint: this way down.
            const arrow = new Shape();
            arrow.moveTo(-0.34, 0);
            arrow.lineTo(0, 0.17);
            arrow.lineTo(0, 0.06);
            arrow.lineTo(0.34, 0.06);
            arrow.lineTo(0.34, -0.06);
            arrow.lineTo(0, -0.06);
            arrow.lineTo(0, -0.17);
            const aGeo = new ExtrudeGeometry(arrow, { depth: 0.02, bevelEnabled: false }).rotateX(
                -Math.PI / 2
            );
            for (let i = 0; i < 5; i++) {
                const a = ((i + 0.5) / 5) * Math.PI * 2 + 0.31,
                    m = new Mesh(aGeo, mark);
                m.position.set(Math.cos(a) * 5.42, 0.21, Math.sin(a) * 5.42);
                m.rotation.y = -a - Math.PI / 2 + Math.PI;
                wheel.add(m);
            }
            scene.add(wheel);

            needle = new Group();
            const black = new MeshStandardMaterial({ color: "#1c1a18", roughness: 0.4 });
            // It lies on the plate, so it has to bend with it.
            black.onBeforeCompile = s => {
                s.uniforms["bulge"] = u.bulge;
                s.vertexShader = s.vertexShader
                    .replace("#include <common>", "#include <common>\nuniform float bulge;")
                    .replace(
                        "#include <begin_vertex>",
                        `float qh=max(0.,1.-dot(position.xz,position.xz)/${(R * R).toFixed(
                            1
                        )});vec3 transformed=position+vec3(0.,bulge*qh*qh,0.);`
                    );
            };
            const strip = new BoxGeometry(1, 0.05, 3.2, 1, 1, 24).translate(0, 0.075, -2.3),
                sp = strip.getAttribute("position") as BufferAttribute;
            for (let i = 0; i < sp.count; i++)
                sp.setX(i, sp.getX(i) * mix(0.24, 0.07, (-0.7 - sp.getZ(i)) / 3.2));
            const blade = new Mesh(strip, black);
            const hub = new Mesh(
                new RingGeometry(0.68, 0.86, 48).rotateX(-Math.PI / 2).translate(0, 0.08, 0),
                black
            );
            blade.castShadow = true;
            needle.add(blade, hub);
            scene.add(needle);
            // The stop peg at 15.
            const peg = new Mesh(new CylinderGeometry(0.07, 0.07, 0.4, 16), brass);
            peg.position.set(-Math.sin(dial(15.45)) * 3.5, 0.2, Math.cos(dial(15.45)) * 3.5);
            peg.castShadow = true;
            scene.add(peg);

            steam = new Puffs(scene, low ? 180 : 420, "#fffaf0");
            bolts = new Debris(scene, new CylinderGeometry(0.09, 0.09, 0.14, 6), brass, 60, 0.07);
            addScreenEffect(c, glass);
            c.shared["drama"] = { turn, show };
        },
        sync: reset
    };

    const drama: Act = {
        name: "druck",
        init() {
            turn.init();
            turn.onClack = (_i, k) => {
                // A spit of steam on every tooth.
                for (let n = 0; n < 5; n++) leak(rand(0, 6.28), 0.25 + k * 0.5);
                if (!show.calm) ctx.rig.punch(v3(0, -0.05, 0));
            };
        },
        signal: (from, kind, data) => turn.signal(from, kind, data),
        on: {
            started: () => {
                settleAt(0);
                hud.count.value = 0;
                home(600);
                return show.run(b => b.wait(500));
            },
            settled: e =>
                show.run(async b => {
                    hud.count.value = e.total;
                    if (e.bust) {
                        // Past the end of the scale: the needle bends round the peg and the glass takes a breath.
                        own = true;
                        const from = needleAt;
                        if (!show.calm) ctx.rig.punch(v3(0, -0.35, 0));
                        sfx.ping(0.7);
                        void ctx.rig.to(
                            { pos: v3(0, 7.2, 8.6), look: v3(0, 0, 0.3), fov: 42 },
                            420,
                            ease.out
                        );
                        await b.tween(
                            300,
                            k => {
                                needleAt = mix(from, 15.4, k);
                                P = mix(P, 1.12, k);
                                swell = 0.5 * k;
                            },
                            ease.in
                        );
                        await b.stop(170);
                        return;
                    }
                    settleAt(e.total);
                    home(700);
                    if (!e.counted) {
                        if (e.before === 15) {
                            // Free, on the very last stroke of the scale. The boiler exhales through its teeth.
                            own = true;
                            sfx.hiss(900, 0.2);
                            hud.say({ big: "Massl.", small: "A 3 is free. Still at 15." });
                            hud.hush(b.wait(1900));
                            void b
                                .tween(
                                    900,
                                    k => {
                                        const dip = Math.sin(Math.PI * k);
                                        P = 1 - 0.62 * dip;
                                        needleAt = 15 - 1.1 * dip;
                                        venting = dip * 0.5;
                                    },
                                    ease.out
                                )
                                .then(() => (own = false));
                            await b.wait(850);
                        }
                        return;
                    }
                    if (e.total === 15) {
                        // Dead on the limit. The needle kisses the peg, and the glass in front of us cracks.
                        void b.tween(170, k => glass.set("crack", k * 0.55), ease.out, 260);
                        void b.wait(230).then(async () => {
                            sfx.ping(1.6, 0.4);
                            await b.stop(show.calm ? 60 : 200);
                            if (!show.calm) ctx.rig.shake(0.35);
                            await b.tween(520, k => glass.set("crack", 0.55 + k * 0.45), ease.out);
                        });
                        hud.say({ big: "15.", small: "Only a 3 saves you now." });
                        hud.hush(b.wait(2200));
                        await b.wait(950);
                    } else if (e.total >= 10) {
                        swell = 0.16 + target * 0.2;
                        if (!show.calm) ctx.rig.punch(v3(0, -0.12 - target * 0.2, 0));
                        await b.wait(260);
                    }
                }),
            died: e =>
                show.run(async b => {
                    const p = props.pawns.get(e.id),
                        last = e.alive <= 1,
                        name = ctx.view().players.find(x => x.id === e.id)?.name ?? "";
                    own = true;
                    const s = v3(0, 0.2, 0).project(ctx.stage.camera);
                    (glass.uniforms.get("hit")!.value as Vector2).set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5);
                    sfx.bang();
                    // Burst.
                    swell = 0;
                    if (show.mayFlash())
                        void b.tween(170, k => glass.set("flash", 0.28 * (1 - k)), ease.out);
                    glass.set("crack", 0);
                    void b
                        .tween(show.calm ? 420 : 760, k => glass.set("burst", k), ease.out)
                        .then(() => glass.set("burst", -1));
                    void b.tween(
                        900,
                        k => glass.set("shock", -Math.cos(k * 9) * (1 - k) * (show.calm ? 0 : 0.9)),
                        ease.linear
                    );
                    if (!show.calm) ctx.rig.shake(0.75);
                    show.slow(520, 0.42);
                    needleGone = true;
                    needle.visible = false;
                    bolts.add(v3(0, 0.4, 0), v3(2.5, 11, 3), {
                        size: new Vector3(0.9, 18, 0.5),
                        life: 2.2,
                        color: new Color("#2a2523")
                    });
                    for (let i = 0; i < 26; i++) {
                        const a = rand(0, 6.28);
                        bolts.add(
                            v3(Math.cos(a) * 4.9, 0.1, Math.sin(a) * 4.9),
                            v3(Math.cos(a) * rand(1, 5), rand(5, 13), Math.sin(a) * rand(1, 5)),
                            { life: rand(1.4, 2.4) }
                        );
                    }
                    for (let i = 0; i < (show.low ? 36 : 70); i++) {
                        const a = rand(0, 6.28),
                            out = v3(Math.cos(a), 0, Math.sin(a));
                        steam.add(
                            out.clone().multiplyScalar(rand(0.3, 4)),
                            out.multiplyScalar(rand(7, 18)).setY(rand(1, 11)),
                            {
                                life: rand(0.6, 1.3),
                                size: rand(0.25, 0.5),
                                grow: 2.4,
                                alpha: 0.3,
                                drag: 2.6
                            }
                        );
                    }
                    if (p) {
                        const from = ctx.seat(e.id).pos;
                        for (let i = 0; i < 30; i++)
                            steam.add(
                                from.clone().setY(-0.5),
                                v3(rand(-0.8, 0.8), rand(5, 18), rand(-0.8, 0.8)),
                                { life: rand(0.5, 1.1), size: 0.25, grow: 3, alpha: 0.5, drag: 1.8 }
                            );
                        void cork(b, p, e.livesLost, last);
                    }
                    settleAt(0);
                    const was = P;
                    void b.tween(700, k => (P = mix(was, 0, k)), ease.out);
                    void ctx.rig.release(900, ease.out);
                    home(900);
                    await b.wait(last ? 520 : 620);
                    hud.count.value = 0;
                    if (last) return;
                    hud.say(
                        e.livesLost > 1
                            ? {
                                  big: `${name}: ${e.livesLost} lives, wasted`,
                                  small: "Should have turned it down."
                              }
                            : {
                                  big: e.id === ctx.me() ? "You are out" : `${name} is out`,
                                  small: "That was the last one."
                              }
                    );
                    hud.hush(b.wait(2300));
                    await b.wait(330 + e.livesLost * 130);
                    // Someone screws the needle back on.
                    needleAt = needleV = 0;
                    needleGone = own = false;
                    needle.visible = true;
                    void b.tween(320, k => needle.scale.setScalar(k), ease.back);
                }),
            owed: e =>
                show.run(async b => {
                    own = true;
                    const high = danger(e.from),
                        chip = props.take(e.id),
                        seat = ctx.seat(e.id);
                    // The life is the plug that gets pulled: it glows, then shoots out.
                    void ctx.rig.to(
                        back(ctx, { pos: v3(0, 11.4, 12.2), look: v3(0, 0, 1), fov: 42 }),
                        620
                    );
                    const counting = b.tween(520 * (1 - turn.p), () => {}, ease.linear);
                    void turn.finish(b, 560);
                    if (chip) {
                        const m = chip.mesh,
                            y = m.position.y;
                        void b.tween(
                            480,
                            k => {
                                m.position.y = y + k * 0.5;
                                m.rotation.y += 0.25 * k;
                            },
                            ease.in
                        );
                    }
                    await counting;
                    await b.wait(40);
                    if (chip) {
                        const m = chip.mesh,
                            from = m.position.clone(),
                            out = seat.inward.clone().multiplyScalar(-2.2);
                        sfx.tok(1.6);
                        void b
                            .tween(
                                1000,
                                k => {
                                    m.position.copy(from).addScaledVector(out, k);
                                    m.position.y = from.y + k * 13;
                                    m.rotation.set(k * 26, 0, k * 17);
                                    m.scale.setScalar(1 - k * 0.5);
                                    if (k < 0.7)
                                        steam.add(m.position, v3(0, -2, 0), {
                                            size: 0.16,
                                            life: 0.6,
                                            alpha: 0.5
                                        });
                                },
                                ease.out
                            )
                            .then(() => (m.visible = false));
                    }
                    // One long breath out.
                    sfx.hiss(1700, 0.5);
                    hud.say({ big: "Owe drahn." });
                    const len = 1350,
                        p0 = P,
                        n0 = needleAt;
                    void b.tween(420, k => glass.set("shock", Math.sin(k * Math.PI) * 0.35), ease.out);
                    void b.tween(260, k => glass.set("crack", glass.get("crack") * (1 - k)));
                    await b.tween(
                        len,
                        k => {
                            venting = high * (1 - k) ** 0.8;
                            P = p0 * (1 - k);
                            needleAt = n0 * (1 - k);
                            const c = Math.round(e.from * (1 - smooth(0, 0.8, k)));
                            if (c !== hud.count.value) hud.count.value = c;
                        },
                        x => 1 - (1 - x) ** 2.1
                    );
                    settleAt(0);
                    venting = 0;
                    own = false;
                    home(700);
                    void ctx.rig.release(700);
                    hud.hush(b.wait(500));
                    turn.reset();
                    await b.wait(120);
                }),
            over: e =>
                show.run(async b => {
                    // All that steam has to go somewhere: under the winner.
                    own = true;
                    settleAt(0);
                    const p = props.pawns.get(e.winner),
                        name = ctx.view().players.find(x => x.id === e.winner)?.name ?? "";
                    hud.count.value = 0;
                    if (!p) return;
                    p.busy = true;
                    const from = p.root.position.clone(),
                        yaw = p.root.rotation.y;
                    void ctx.rig.to(
                        back(ctx, { pos: v3(0, 4.6, 14.2), look: v3(0, 2.3, 0), fov: 40 }),
                        1500
                    );
                    const die = ctx.shared["die"] as Mesh | undefined;
                    if (die)
                        void b
                            .tween(
                                300,
                                k => die.position.setY(0.4 + k * 1.2 - 2.6 * k * k * (k > 0.6 ? 0 : 0)),
                                ease.out
                            )
                            .then(() =>
                                b.tween(
                                    500,
                                    k => die.position.set(-2.4 * k, 1.6 - 1.2 * k * k, 1.6 * k),
                                    ease.linear
                                )
                            );
                    void b.tween(1000, k => {
                        P = 0.9 * Math.sin(Math.PI * k);
                        needleAt = 15 * k;
                    });
                    await b.tween(620, k => {
                        p.root.position.lerpVectors(from, v3(0, 0.02, 0), k);
                        p.root.position.y = mix(from.y, 0.02, k) + Math.sin(Math.PI * k) * 2.4;
                    });
                    sfx.thud(0.5);
                    p.body.scale.y = 0.7;
                    void b.tween(260, k => (p.body.scale.y = 0.7 + 0.3 * k), ease.back);
                    await b.wait(140);
                    sfx.hiss(5200, 0.35);
                    hud.say({
                        big: e.winner === ctx.me() ? "You hold" : `${name} holds`,
                        small: "Everyone else blew."
                    });
                    void b.tween(700, k => (jet = k), ease.back);
                    const t0 = ctx.clock.t;
                    void b.tween(
                        8000,
                        () => {
                            const t = ctx.clock.t - t0;
                            const y = 3.1 * jet + Math.sin(t * 5.2) * 0.22 * jet;
                            p.root.position.set(
                                Math.sin(t * 2.3) * 0.16,
                                0.02 + y,
                                Math.cos(t * 1.9) * 0.12
                            );
                            p.root.rotation.set(
                                Math.sin(t * 3.1) * 0.13,
                                yaw + t * 1.7 * jet,
                                Math.cos(t * 2.7) * 0.13
                            );
                            venting = 0.35 * (0.5 + 0.5 * Math.sin(t * 6));
                        },
                        ease.linear
                    );
                    await b.wait(1600);
                })
        },
        update(dt, t) {
            if (!show.ready) return;
            show.update(dt);
            turn.update();
            const f = 1 - turn.p * 0.62;
            if (!own) {
                P = damp(P, target * f, 6, dt);
                // A real needle: sprung, overshooting, shivering when it matters.
                const to = Math.min(15.15, count * (1 - turn.p * 0.5));
                for (let i = 0; i < 2; i++) {
                    needleV += ((to - needleAt) * 210 - needleV * 15) * (dt / 2);
                    needleAt += needleV * (dt / 2);
                }
                if (needleAt > 15.35) {
                    needleAt = 15.35;
                    needleV *= -0.35;
                }
                const h = turn.p > 0 ? Math.round(count * (1 - turn.p * 0.5)) : count;
                if (hud.count.value !== h) hud.count.value = h;
            } else if (P > 0.02 && turn.turning) P = damp(P, target * f, 6, dt);
            swell = damp(swell, 0, 5, dt);
            const calm = show.calm ? 0 : 1,
                shiver = Math.sin(t * 71) * Math.sin(t * 53) * P * P,
                pulse = Math.sin(t * (4 + P * 9)) * P * 0.05,
                all = P + swell;
            needle.rotation.y = -dial(needleAt + shiver * 0.16 * calm) + Math.PI;
            wheel.rotation.y = turn.angle + shiver * 0.006 * calm;
            u.bulge.value = all * 0.95 + pulse * calm;
            u.open.value = smooth(0.3, 1.02, P) * 1.02;
            u.ember.value = smooth(0.4, 1, P) * (0.86 + 0.14 * Math.sin(t * 7));
            props.lift = r => u.bulge.value * (1 - (r / R) ** 2) ** 2;
            props.rattle =
                clamp((P - 0.35) / 0.65) ** 1.6 * 0.11 * calm +
                (turn.turning && turn.p < 1 ? 0.012 : 0);
            const die = ctx.shared["die"] as Mesh | undefined;
            if (die && jet === 0) dieLift(die, u.bulge.value);
            const heat = smooth(0.25, 1.05, all);
            (ctx.stage.scene.background as Color).lerpColors(COLD, HOT, heat);
            floorMat.color.lerpColors(COLD, HOT, heat);
            sun.intensity = mix(2.5, 1.7, heat);
            sun.color.set("#fff4e0").lerp(new Color("#ffb27a"), heat);
            sky.intensity = mix(1.5, 0.75, heat);
            glow.intensity = heat * 60;
            glass.set("p", all * (show.calm ? 0.35 : 1));
            glass.set("heat", heat);
            glass.set("vent", venting);
            glass.set("time", t % 1000);
            hud.mood.value = Math.round(heat * 20) / 20;
            if (dt > 0) {
                // Leaks: a few fixed bad joints first, then everywhere.
                const rate = (P > 0.5 ? (P - 0.5) * 60 : 0) * dt;
                for (let i = 0; i < rate + (Math.random() < rate % 1 ? 1 : 0) - 0.5; i++)
                    leak(
                        [0.5, 2.4, 3.9, 5.4][Math.floor(rand(0, 4))]! + rand(-0.03, 0.03),
                        0.3 + P * 0.6
                    );
                const v = venting * (show.low ? 160 : 420) * dt;
                for (let i = 0; i < v; i++) leak(((i + rand(0, 1)) / v) * 6.283, 0.5 + venting, 1.4);
                if (jet > 0.2)
                    for (let i = 0; i < (show.low ? 2 : 5); i++)
                        steam.add(
                            v3(rand(-0.25, 0.25), 0.1, rand(-0.25, 0.25)),
                            v3(rand(-0.8, 0.8), rand(7, 11), rand(-0.8, 0.8)),
                            { life: rand(0.45, 0.75), size: 0.3, grow: 2, alpha: 0.42, drag: 2.2 }
                        );
            }
            const px = ctx.stage.renderer.domElement.height;
            steam.update(dt, px);
            bolts.update(dt);
            void needleGone;
        }
    };
    return {
        world,
        seats: props.act,
        extra: [drama],
        hud: makeHud(hud, {
            owe: "Owe drahn",
            hint: "or grab the red wheel and turn it",
            css: `.dh{--ink:#1f2624;--font:"Barlow Condensed",sans-serif;--r:4px;--pip:1px;--off:rgba(0,0,0,.2);--numfont:700 112px/.8 "Barlow Condensed",sans-serif;font-size:20px;letter-spacing:.01em}
.dh.deep{--ink:#ffe9cf;--off:rgba(255,255,255,.2)}
.dh .who>div.on{background:#efe5cd;color:#1f2624;box-shadow:0 2px 0 rgba(0,0,0,.25)}
.dh .num{top:96px;left:0;right:0;text-align:center}.dh .num.hot{color:#ffdf9e}.dh .num.over{color:#fff}
.dh .do button{font-size:24px;border-radius:6px;font-weight:700;background:#efe5cd;color:#1f2624;box-shadow:0 4px 0 #b9ac8c,0 8px 14px rgba(0,0,0,.25);flex:1 1 130px;max-width:230px;min-height:66px}
.dh .do .owe:not(:disabled){background:#c62c18;color:#fff3d8;box-shadow:0 4px 0 #7c170a,0 8px 14px rgba(0,0,0,.3)}
.dh .do .pick{border-left:10px solid var(--c);flex-basis:90px}
.dh .cap{font-size:32px;font-weight:700;bottom:112px;color:#fff3d8;text-shadow:0 2px 8px rgba(60,10,0,.55)}.dh .hint{bottom:98px;font-size:18px}
@media (min-width:700px){.dh .num{left:28px;right:auto;top:20px;font-size:150px}}`
        })
    };
}
