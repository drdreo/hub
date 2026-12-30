/** Things all three takes draw with: baked textures, the die itself, contact shadow, dust, marks. */
import {
    BufferAttribute,
    BufferGeometry,
    CanvasTexture,
    Color,
    DirectionalLight,
    DoubleSide,
    InstancedMesh,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    MeshPhysicalMaterial,
    PlaneGeometry,
    PMREMGenerator,
    Points,
    Quaternion,
    RepeatWrapping,
    Scene,
    ShaderMaterial,
    SphereGeometry,
    SRGBColorSpace,
    Vector3,
    type IUniform
} from "three";
import type { Stage } from "../../src/stage/stage.ts";
import { FACES, mulberry } from "./sim.ts";

export const UP = new Vector3(0, 1, 0);

// ------------------------------------------------------------------------------------------ textures
/** Tiling value noise, several octaves, 0..1. */
export function fbm(w: number, h: number, fx: number, fy: number, oct: number, seed: number) {
    const out = new Float32Array(w * h),
        r = mulberry(seed);
    let amp = 0.5,
        sum = 0;
    for (let o = 0; o < oct; o++, amp *= 0.55, fx *= 2, fy *= 2) {
        const cx = Math.min(w, fx),
            cy = Math.min(h, fy),
            g = Float32Array.from({ length: cx * cy }, r);
        sum += amp;
        for (let y = 0; y < h; y++) {
            const v = (y / h) * cy,
                j = Math.floor(v),
                ty = v - j,
                sy = ty * ty * (3 - 2 * ty),
                a = (j % cy) * cx,
                b = ((j + 1) % cy) * cx;
            for (let x = 0; x < w; x++) {
                const u = (x / w) * cx,
                    i = Math.floor(u),
                    tx = u - i,
                    sx = tx * tx * (3 - 2 * tx),
                    i1 = (i + 1) % cx;
                const p = g[a + i]! + (g[a + i1]! - g[a + i]!) * sx,
                    q = g[b + i]! + (g[b + i1]! - g[b + i]!) * sx;
                out[y * w + x]! += amp * (p + (q - p) * sy);
            }
        }
    }
    for (let i = 0; i < out.length; i++) out[i]! /= sum;
    return out;
}
export function canvas(w: number, h: number) {
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
    return [c, c.getContext("2d")!] as const;
}
/** Paint pixel by pixel. `fn` returns r g b in 0..255 and a grey height that becomes the bump map. */
export function bake(
    w: number,
    h: number,
    fn: (i: number, x: number, y: number) => [number, number, number, number],
    over?: (g: CanvasRenderingContext2D) => void
) {
    const [c, g] = canvas(w, h),
        [c2, g2] = canvas(w, h),
        a = g.createImageData(w, h),
        b = g2.createImageData(w, h);
    for (let y = 0, i = 0; y < h; y++)
        for (let x = 0; x < w; x++, i++) {
            const p = fn(i, x, y);
            a.data.set([p[0], p[1], p[2], 255], i * 4);
            b.data.set([p[3], p[3], p[3], 255], i * 4);
        }
    g.putImageData(a, 0, 0);
    g2.putImageData(b, 0, 0);
    over?.(g);
    const map = new CanvasTexture(c),
        bump = new CanvasTexture(c2);
    map.colorSpace = SRGBColorSpace;
    for (const t of [map, bump]) {
        t.wrapS = t.wrapT = RepeatWrapping;
        t.anisotropy = 8;
    }
    return { map, bump };
}
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a: number, b: number, x: number) => {
    const k = clamp((x - a) / (b - a));
    return k * k * (3 - 2 * k);
};

// ------------------------------------------------------------------------------------------ light
export interface Softbox {
    pos: [number, number, number];
    size: number;
    color: string;
    power: number;
}
/** A few big soft lamps for reflections, and one hard key from behind so the top face is always the brightest. */
export function light(
    stage: Stage,
    o: {
        boxes: Softbox[];
        ambient: string;
        env: number;
        key: [number, number, number];
        color: string;
        power: number;
    }
) {
    const room = new Scene();
    room.background = new Color(o.ambient);
    for (const b of o.boxes) {
        const m = new Mesh(
            new SphereGeometry(b.size, 16, 12),
            new MeshBasicMaterial({ color: new Color(b.color).multiplyScalar(b.power) })
        );
        m.position.set(...b.pos);
        room.add(m);
    }
    const p = new PMREMGenerator(stage.renderer);
    stage.scene.environment = p.fromScene(room, 0.06).texture;
    stage.scene.environmentIntensity = o.env;
    p.dispose();
    const key = new DirectionalLight(o.color, o.power),
        n = stage.quality === "high" ? 2048 : 1024;
    key.position.set(...o.key);
    key.castShadow = true;
    key.shadow.mapSize.set(n, n);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 3;
    Object.assign(key.shadow.camera, {
        left: -7.5,
        right: 7.5,
        top: 7.5,
        bottom: -7.5,
        near: 1,
        far: 30
    });
    stage.scene.add(key);
    return key;
}

// ------------------------------------------------------------------------------------------ the die
const PIPS: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 3, 6, 2, 5, 8]
};
/**
 * A rounded cube with real holes for pips. Attribute `pip` is the distance to the edge of the nearest hole
 * (negative inside, in units of the edge length) and `face` is the number it belongs to.
 */
export function dieGeometry(
    size: number,
    seg: number,
    o: { round: number; pip: number; deep: number }
) {
    const N = seg + 1,
        pos = new Float32Array(6 * N * N * 3),
        nor = new Float32Array(6 * N * N * 3),
        pip = new Float32Array(6 * N * N),
        face = new Float32Array(6 * N * N),
        idx: number[] = [];
    // normal, right, down for +x -x +y -y +z -z
    const frames = [
        [1, 0, 0, 0, 0, -1, 0, -1, 0],
        [-1, 0, 0, 0, 0, 1, 0, -1, 0],
        [0, 1, 0, 1, 0, 0, 0, 0, 1],
        [0, -1, 0, 1, 0, 0, 0, 0, -1],
        [0, 0, 1, 1, 0, 0, 0, -1, 0],
        [0, 0, -1, -1, 0, 0, 0, -1, 0]
    ].map(
        f => [0, 3, 6].map(i => new Vector3(f[i], f[i + 1], f[i + 2])) as [Vector3, Vector3, Vector3]
    );
    const P = new Vector3(),
        I = new Vector3(),
        D = new Vector3();
    let v = 0;
    for (let f = 0; f < 6; f++) {
        const [n, r, d] = frames[f]!,
            num = FACES[f]!,
            R = num === 1 ? o.pip * 1.45 : o.pip,
            spots = PIPS[num]!.map(
                p => [((p % 3) - 1) * 0.255, (Math.floor(p / 3) - 1) * 0.255] as const
            );
        const base = v;
        for (let j = 0; j < N; j++)
            for (let i = 0; i < N; i++, v++) {
                // Bunch the lines up near the edges, where the rounding is.
                const warp = (k: number) => {
                    const x = (k / seg) * 2 - 1;
                    return (x * 0.5 * (1 + 0.18 * (1 - x * x))) as number;
                };
                const a = warp(i),
                    b = warp(j);
                P.copy(n).multiplyScalar(0.5).addScaledVector(r, a).addScaledVector(d, b);
                const m = 0.5 - o.round;
                I.set(clamp(P.x, -m, m), clamp(P.y, -m, m), clamp(P.z, -m, m));
                D.copy(P).sub(I).normalize();
                P.copy(I).addScaledVector(D, o.round);
                let near = 1,
                    dx = 0,
                    dy = 0;
                for (const [sx, sy] of spots) {
                    const q = Math.hypot(a - sx, b - sy) - R;
                    if (q < near) [near, dx, dy] = [q, a - sx, b - sy];
                }
                if (near < 0) {
                    // A drilled hollow: steep at the lip, round at the bottom.
                    const k = 1 + near / R,
                        depth = o.deep * R * (1 - k ** 2.6),
                        slope = o.deep * 2.6 * k ** 1.6,
                        l = Math.hypot(dx, dy) || 1;
                    P.addScaledVector(n, -depth);
                    D.copy(n)
                        .addScaledVector(r, (-slope * dx) / l)
                        .addScaledVector(d, (-slope * dy) / l)
                        .normalize();
                }
                P.multiplyScalar(size).toArray(pos, v * 3);
                D.toArray(nor, v * 3);
                pip[v] = near;
                face[v] = num;
                if (i < seg && j < seg) {
                    const q = base + j * N + i;
                    idx.push(q, q + N, q + 1, q + 1, q + N, q + N + 1);
                }
            }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("normal", new BufferAttribute(nor, 3));
    g.setAttribute("pip", new BufferAttribute(pip, 1));
    g.setAttribute("face", new BufferAttribute(face, 1));
    g.setIndex(idx);
    return g;
}

export const NOISE = /* glsl */ `
float h31(vec3 p){p=fract(p*vec3(.1031,.11369,.13787));p+=dot(p,p.yzx+19.19);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){return vn(p)*.55+vn(p*2.1+7.)*.3+vn(p*4.3+3.)*.15;}`;

/**
 * `paint` is glsl that may change `diffuseColor.rgb`, `rough`, `metal` and `glow`. It can read `P` (place on the die,
 * -.5..+.5), `pipD`, `faceN` and `edge` (1 on the edges).
 */
export function dieMaterial(
    size: number,
    paint: string,
    uniforms: Record<string, IUniform>,
    clearcoat = 0
) {
    const m = new MeshPhysicalMaterial({
        color: "#fff",
        roughness: 0.5,
        clearcoat,
        clearcoatRoughness: 0.25
    });
    m.onBeforeCompile = s => {
        Object.assign(s.uniforms, uniforms);
        s.vertexShader = s.vertexShader
            .replace(
                "#include <common>",
                "#include <common>\nattribute float pip;attribute float face;varying float pipD;varying float faceN;varying vec3 dP;"
            )
            .replace(
                "#include <begin_vertex>",
                `#include <begin_vertex>\npipD=pip;faceN=face;dP=position/${size.toFixed(4)};`
            );
        s.fragmentShader = s.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>\nvarying float pipD;varying float faceN;varying vec3 dP;${Object.keys(
                    uniforms
                )
                    .map(k => `uniform ${uniforms[k]!.value instanceof Color ? "vec3" : "float"} ${k};`)
                    .join("")}${NOISE}float rough;float metal;vec3 glow;`
            )
            .replace(
                "#include <color_fragment>",
                `vec3 P=dP;rough=roughness;metal=0.;glow=vec3(0.);vec3 A=abs(P);
                float edge=smoothstep(.40,.5,max(min(A.x,A.y),max(min(A.y,A.z),min(A.x,A.z))));{${paint}}`
            )
            .replace("#include <roughnessmap_fragment>", "float roughnessFactor=rough;")
            .replace("#include <metalnessmap_fragment>", "float metalnessFactor=metal;")
            .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=glow;");
    };
    m.customProgramCacheKey = () => paint;
    return m;
}
/** Old ivory: long fibres, dark pores, brown where hands have rubbed it. The 3 is inlaid with green copper. */
export const BONE_PAINT = /* glsl */ `
 float fib=vn(vec3(P.x*7.,P.y*46.,P.z*46.)+vec3(vn(P*5.)*2.));
 float cloud=fb(P*3.2+2.);
 vec3 c=mix(vec3(1.,.93,.77),vec3(.84,.69,.46),cloud*.7);
 c*=.90+.16*fib;
 float pore=smoothstep(.80,.93,vn(vec3(P.x*24.,P.y*95.,P.z*95.)));
 c=mix(c,vec3(.34,.22,.12),pore*.55);
 float worn=edge*(.45+.9*fb(P*9.));
 c=mix(c,vec3(.50,.32,.15),clamp(worn,0.,1.)*.62);
 float crack=smoothstep(.018,.0,abs(fb(P*2.3+11.)-.5))*smoothstep(.45,.62,fb(P*1.7+4.));
 c=mix(c,vec3(.24,.14,.07),crack*.8);
 float in_=1.-smoothstep(-.012,.004,pipD), halo=1.-smoothstep(0.,.05,pipD);
 c=mix(c,c*vec3(.62,.50,.38),halo*.55);
 rough=.36+.25*fib+.2*pore;
 vec3 ink=vec3(.030,.022,.020);
 if(faceN>2.5&&faceN<3.5){float v=fb(P*22.);ink=mix(vec3(.0,.36,.26),vec3(.10,.66,.48),v);glow=vec3(.10,.95,.62)*in_*joy;}
 diffuseColor.rgb=mix(c,ink,in_);rough=mix(rough,.55,in_);`;

/** Red kitchen enamel on iron: glassy, chipped at the corners down to the rust. */
export const ENAMEL_PAINT = /* glsl */ `
 vec3 c=mix(vec3(.60,.012,.008),vec3(.40,.004,.006),fb(P*2.6)*.8);
 float in_=1.-smoothstep(-.006,.003,pipD);
 vec3 white=mix(vec3(.93,.90,.82),vec3(.80,.77,.68),fb(P*7.));
 if(faceN>2.5&&faceN<3.5){white=mix(vec3(.12,.60,.40),vec3(.26,.78,.55),fb(P*7.));glow=vec3(.1,.9,.5)*in_*joy;}
 c=mix(c,white,in_);
 float n=fb(P*7.5+3.)*.62+fb(P*21.)*.38;
 float corner=smoothstep(.36,.5,min(A.x,min(max(A.y,A.z),1.)))*smoothstep(.36,.5,min(max(A.x,A.z),A.y))*smoothstep(.36,.5,A.z);
 float bare=smoothstep(.0,.035,edge*.52+corner*.25-n);
 float lip=smoothstep(.0,.02,edge*.52+corner*.25-n+.045)-bare;
 vec3 iron=mix(vec3(.055,.045,.042),vec3(.27,.105,.04),smoothstep(.35,.7,fb(P*15.)));
 c=mix(c,vec3(.10,.02,.02),lip*.8);
 rough=.16+.10*fb(P*5.);
 diffuseColor.rgb=mix(c,iron,bare);rough=mix(rough,.78,bare);
 float run_=smoothstep(.62,.8,vn(vec3(P.x*38.,P.y*3.,P.z*38.)))*smoothstep(.2,.5,edge+.25)*.35;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.07,.03),run_*(1.-in_*.4));`;
/** Bog oak, black and waxed, with pips of bone. */
export const OAK_PAINT = /* glsl */ `
 float ring=vn(vec3(P.x*3.,P.y*34.+vn(P*4.)*5.,P.z*34.));
 vec3 c=mix(vec3(.008,.006,.006),vec3(.038,.024,.018),ring*.8);
 c=mix(c,vec3(.24,.15,.09),clamp(edge*(.3+.9*fb(P*8.)),0.,1.)*.5);
 rough=.42+.2*ring;
 float in_=1.-smoothstep(-.012,.004,pipD);
 vec3 ink=mix(vec3(1.,.95,.82),vec3(.90,.78,.56),fb(P*14.)*.6);
 if(faceN>2.5&&faceN<3.5){ink=mix(vec3(.10,.62,.42),vec3(.30,.85,.62),fb(P*20.));glow=vec3(.10,.95,.55)*in_*joy;}
 diffuseColor.rgb=mix(c,ink,in_);rough=mix(rough,.6,in_);`;

// ------------------------------------------------------------------------------------------ contact shadow
/** Exact ambient occlusion of a box on the floor (Inigo Quilez' formula), so the gap under a tilted die reads true. */
export function contactShadow(size: number, strength: number, tint = "#000") {
    const u = {
        inv: { value: new Matrix4() },
        rad: { value: size * 0.485 },
        k: { value: strength },
        tint: { value: new Color(tint) }
    };
    const m = new Mesh(
        new PlaneGeometry(size * 7, size * 7).rotateX(-Math.PI / 2),
        new ShaderMaterial({
            uniforms: u,
            transparent: true,
            depthWrite: false,
            vertexShader:
                "varying vec3 w;varying vec2 e;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;e=uv*2.-1.;gl_Position=projectionMatrix*viewMatrix*p;}",
            fragmentShader: /* glsl */ `
varying vec3 w;varying vec2 e;uniform mat4 inv;uniform float rad;uniform float k;uniform vec3 tint;
float ac(float x){return acos(clamp(x,-1.,1.));}
void main(){
 vec3 p=(inv*vec4(w.x,0.,w.z,1.)).xyz,n=(inv*vec4(0.,1.,0.,0.)).xyz;
 vec3 f=rad*vec3(p.x<0.?-1.:1.,p.y<0.?-1.:1.,p.z<0.?-1.:1.);
 vec3 s=sign(vec3(rad)-abs(p));
 vec3 a=normalize(vec3(1.,1.,-1.)*f-p),b=normalize(vec3(1.,s.x,s.x)*f-p),c=normalize(vec3(1.,-1.,1.)*f-p),
      d=normalize(vec3(s.z,s.z,1.)*f-p),g=normalize(vec3(-1.,1.,1.)*f-p),h=normalize(vec3(s.y,1.,s.y)*f-p);
 float o=abs(dot(n,normalize(cross(a,b)))*ac(dot(a,b))+dot(n,normalize(cross(b,c)))*ac(dot(b,c))+
   dot(n,normalize(cross(c,d)))*ac(dot(c,d))+dot(n,normalize(cross(d,g)))*ac(dot(d,g))+
   dot(n,normalize(cross(g,h)))*ac(dot(g,h))+dot(n,normalize(cross(h,a)))*ac(dot(h,a)))/6.2831;
 o=1.-pow(1.-clamp(o,0.,1.),1.6);
 gl_FragColor=vec4(tint,o*k*smoothstep(1.,.6,length(e)));
}`
        })
    );
    m.renderOrder = 2;
    m.position.y = 0.006;
    return {
        mesh: m,
        /** For a die that changes size. The pose then carries no scale. */
        size(s: number) {
            u.rad.value = s * 0.485;
            m.scale.setScalar(s / size);
        },
        k: u.k,
        update(o: { position: Vector3; quaternion: Quaternion }) {
            u.inv.value.compose(o.position, o.quaternion, new Vector3(1, 1, 1)).invert();
            m.position.x = o.position.x;
            m.position.z = o.position.z;
        }
    };
}

// ------------------------------------------------------------------------------------------ dust
export interface Puff {
    pos: Vector3;
    vel: Vector3;
    size: number;
    life: number;
    color: Color;
    alpha: number;
    /** Falls and lies on the floor instead of drifting. */ chip?: boolean;
}
export class Dust {
    readonly points: Points<BufferGeometry, ShaderMaterial>;
    private i = 0;
    private a: Record<string, BufferAttribute> = {};
    private now = { value: 0 };
    constructor(
        private max: number,
        private stage: Stage,
        chipG = 30
    ) {
        const g = new BufferGeometry();
        for (const [k, n] of [
            ["position", 3],
            ["vel", 3],
            ["col", 4],
            ["info", 4]
        ] as const)
            g.setAttribute(k, (this.a[k] = new BufferAttribute(new Float32Array(max * n), n)));
        this.points = new Points(
            g,
            new ShaderMaterial({
                transparent: true,
                depthWrite: false,
                uniforms: { now: this.now, px: { value: 1 }, G: { value: chipG } },
                vertexShader: /* glsl */ `
attribute vec3 vel;attribute vec4 col,info;uniform float now,px,G;varying vec4 c;varying float chip,sd;
void main(){sd=info.x*7.+position.x*3.+vel.z;float t=now-info.x,k=t/info.y;chip=info.w;c=col;vec3 p=position;float s=info.z;
 if(k<0.||k>1.||info.y<=0.){gl_Position=vec4(9.);gl_PointSize=0.;return;}
 if(chip>.5){p+=vel*t*vec3(1.,1.,1.);p.y-=.5*G*t*t;
   if(p.y<.02){float th=(vel.y+sqrt(max(0.,vel.y*vel.y+2.*G*position.y)))/G;p=position+vel*(th+(1.-exp(-(t-th)*9.))/9.);p.y=.02;}
   c.a*=1.-smoothstep(.7,1.,k);}
 else{p+=vel*(1.-exp(-t*5.))/5.;p.y+=t*.12;s*=1.+k*2.4;c.a*=pow(1.-k,1.6)*smoothstep(0.,.06,k);}
 vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=max(1.,s*px/-m.z);
 // Soft puffs count as nearer than they are, so the floor does not cut them in half.
 if(chip<.5){vec4 q=projectionMatrix*(m+vec4(0.,0.,s*.6,0.));gl_Position.z=q.z/q.w*gl_Position.w;}}`,
                fragmentShader: /* glsl */ `
${NOISE}varying vec4 c;varying float chip,sd;void main(){vec2 q=gl_PointCoord*2.-1.;
 float a=chip>.5?step(abs(q.x)+abs(q.y)*.8,.9):pow(max(0.,1.-dot(q,q)-.75*vn(vec3(q*2.4,sd))),1.3)*1.5;if(a<.004)discard;gl_FragColor=vec4(c.rgb,c.a*a);}`
            })
        );
        this.points.frustumCulled = false;
        this.points.renderOrder = 6;
    }
    add(p: Puff) {
        const i = this.i++ % this.max;
        this.a.position!.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
        this.a.vel!.setXYZ(i, p.vel.x, p.vel.y, p.vel.z);
        this.a.col!.setXYZW(i, p.color.r, p.color.g, p.color.b, p.alpha);
        this.a.info!.setXYZW(i, this.now.value, p.life, p.size, p.chip ? 1 : 0);
        for (const k in this.a) this.a[k]!.needsUpdate = true;
    }
    /** A ring of dust along the floor. */
    ring(
        at: Vector3,
        n: number,
        speed: number,
        size: number,
        life: number,
        color: Color,
        alpha: number,
        r = size * 0.4
    ) {
        for (let i = 0; i < n; i++) {
            const a = Math.random() * 7,
                s = speed * (0.55 + Math.random() * 0.6);
            this.add({
                pos: at.clone().add(new Vector3(Math.cos(a) * r, size * 0.2, Math.sin(a) * r)),
                vel: new Vector3(Math.cos(a) * s, Math.random() * speed * 0.16, Math.sin(a) * s),
                size: size * (0.6 + Math.random() * 0.8),
                life: life * (0.6 + Math.random() * 0.6),
                color,
                alpha
            });
        }
    }
    chips(at: Vector3, n: number, speed: number, size: number, colors: Color[], bias?: Vector3) {
        for (let i = 0; i < n; i++) {
            const a = Math.random() * 7,
                s = speed * (0.2 + Math.random() ** 2);
            const v = new Vector3(
                Math.cos(a) * s,
                speed * (0.3 + Math.random() * 0.7),
                Math.sin(a) * s
            );
            if (bias) v.addScaledVector(bias, Math.random());
            this.add({
                pos: at.clone().setY(Math.max(0.03, at.y)),
                vel: v,
                size: size * (0.4 + Math.random() ** 2),
                life: 0.7 + Math.random() * 0.9,
                color: colors[(Math.random() * colors.length) | 0]!,
                alpha: 1,
                chip: true
            });
        }
    }
    update(dt: number) {
        this.now.value += dt;
        const c = this.stage.camera;
        this.points.material.uniforms.px!.value =
            this.stage.renderer.domElement.height / 2 / Math.tan((c.fov * Math.PI) / 360);
    }
}

// ------------------------------------------------------------------------------------------ marks
/** Marks that stay on the floor. The oldest make room for the newest. */
export class Marks {
    readonly mesh: InstancedMesh<PlaneGeometry, MeshBasicMaterial>;
    private i = 0;
    constructor(
        private max: number,
        tex: CanvasTexture,
        opacity: number,
        y = 0.003,
        /** Nothing is drawn beyond this distance from the middle. */ clip = 99
    ) {
        const mat = new MeshBasicMaterial({
            map: tex,
            transparent: true,
            depthWrite: false,
            opacity,
            side: DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -2
        });
        mat.onBeforeCompile = s => {
            s.vertexShader = s.vertexShader
                .replace("#include <common>", "#include <common>\nvarying vec2 flr;")
                .replace(
                    "#include <begin_vertex>",
                    "#include <begin_vertex>\nflr=(instanceMatrix*vec4(position,1.)).xz;"
                );
            s.fragmentShader = s.fragmentShader
                .replace("#include <common>", "#include <common>\nvarying vec2 flr;")
                .replace(
                    "#include <map_fragment>",
                    `if(length(flr)>${clip.toFixed(2)})discard;\n#include <map_fragment>`
                );
        };
        mat.customProgramCacheKey = () => `marks${clip}`;
        this.mesh = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, max);
        this.mesh.position.y = y;
        this.mesh.renderOrder = 1;
        this.mesh.frustumCulled = false;
        this.mesh.receiveShadow = false;
        this.clear();
    }
    clear() {
        const z = new Matrix4().makeScale(0, 0, 0);
        for (let i = 0; i < this.max; i++) this.mesh.setMatrixAt(i, z);
        this.mesh.instanceMatrix.needsUpdate = true;
        this.i = 0;
    }
    add(x: number, z: number, angle: number, l: number, w: number) {
        const i = this.i++ % this.max;
        this.mesh.setMatrixAt(
            i,
            new Matrix4().compose(
                new Vector3(x, (i / this.max) * 0.002, z),
                new Quaternion().setFromAxisAngle(UP, angle),
                new Vector3(l, 1, w)
            )
        );
        this.mesh.instanceMatrix.needsUpdate = true;
    }
}
