import {
    AdditiveBlending,
    BufferAttribute,
    BufferGeometry,
    Color,
    DynamicDrawUsage,
    Euler,
    InstancedMesh,
    Matrix4,
    NormalBlending,
    Points,
    Quaternion,
    ShaderMaterial,
    Vector3,
    type BufferGeometry as Geo,
    type Material,
    type Scene
} from "three";
import { TABLE } from "../../../src/stage/stage.ts";

interface Puff {
    p: Vector3;
    v: Vector3;
    age: number;
    life: number;
    size: number;
    grow: number;
    drag: number;
    rise: number;
    alpha: number;
    turn: number;
}
/** Soft smoke in one draw call. Reuses the oldest puff when full. */
export class Puffs {
    private list: Puff[] = [];
    private next = 0;
    private geo = new BufferGeometry();
    readonly mat: ShaderMaterial;
    constructor(
        scene: Scene,
        private max: number,
        color = "#fff",
        glow = false
    ) {
        const attr = (n: string, k: number) =>
            this.geo.setAttribute(
                n,
                new BufferAttribute(new Float32Array(max * k), k).setUsage(DynamicDrawUsage)
            );
        attr("position", 3);
        attr("look", 3);
        this.mat = new ShaderMaterial({
            uniforms: { color: { value: new Color(color) }, h: { value: 600 } },
            transparent: true,
            depthWrite: false,
            blending: glow ? AdditiveBlending : NormalBlending,
            vertexShader: `attribute vec3 look;varying vec2 l;uniform float h;void main(){l=look.yz;vec4 m=modelViewMatrix*vec4(position,1.);
gl_Position=projectionMatrix*m;gl_PointSize=look.x*h*projectionMatrix[1][1]*.5/-m.z;}`,
            fragmentShader: `uniform vec3 color;varying vec2 l;
float n(vec2 p){return sin(p.x*3.1+sin(p.y*2.7+l.y))*sin(p.y*3.7+sin(p.x*2.1-l.y*1.7));}
void main(){vec2 p=gl_PointCoord*2.-1.;float c=cos(l.y),s=sin(l.y);p=mat2(c,-s,s,c)*p;
float r=length(p)+n(p*1.6)*.16+n(p*3.7+4.)*.08;float a=smoothstep(1.,.15,r)*l.x;if(a<.004)discard;
gl_FragColor=vec4(color*(.82+.3*n(p*1.3+2.)*.5+.18*(-p.y)),a);}`
        });
        const m = new Points(this.geo, this.mat);
        m.frustumCulled = false;
        m.renderOrder = 5;
        scene.add(m);
    }
    add(p: Vector3, v: Vector3, o: Partial<Omit<Puff, "p" | "v">> = {}) {
        const q = {
            p: p.clone(),
            v: v.clone(),
            age: 0,
            life: 1,
            size: 0.4,
            grow: 1.6,
            drag: 2.4,
            rise: 0.6,
            alpha: 0.6,
            turn: Math.random() * 6.3,
            ...o
        };
        if (this.list.length < this.max) this.list.push(q);
        else this.list[this.next++ % this.max] = q;
    }
    clear() {
        this.list = [];
    }
    update(dt: number, pixels: number) {
        this.mat.uniforms["h"]!.value = pixels;
        this.list = this.list.filter(q => (q.age += dt) < q.life);
        const pos = this.geo.getAttribute("position") as BufferAttribute,
            look = this.geo.getAttribute("look") as BufferAttribute;
        this.list.forEach((q, i) => {
            const k = q.age / q.life;
            q.v.multiplyScalar(Math.exp(-q.drag * dt));
            q.v.y += q.rise * dt;
            q.p.addScaledVector(q.v, dt);
            pos.setXYZ(i, q.p.x, q.p.y, q.p.z);
            look.setXYZ(
                i,
                q.size * (1 + q.grow * Math.sqrt(k)) * 2,
                q.alpha * (1 - k) ** 1.3 * Math.min(1, k * 14),
                q.turn + q.age * 0.5
            );
        });
        this.geo.setDrawRange(0, this.list.length);
        pos.needsUpdate = look.needsUpdate = true;
    }
}

interface Bit {
    p: Vector3;
    v: Vector3;
    q: Quaternion;
    axis: Vector3;
    spin: number;
    size: Vector3;
    life: number;
    rest: boolean;
    flat: boolean;
}
const UP = new Vector3(0, 1, 0);
/** Coins, splinters, shards: things that fly, bounce off the table and lie about. One draw call. */
export class Debris {
    readonly mesh: InstancedMesh;
    private list: (Bit | null)[];
    private next = 0;
    private m = new Matrix4();
    private dq = new Quaternion();
    gravity = 22;
    /** Half thickness: how far above the table a resting piece sits. */
    constructor(
        scene: Scene,
        geo: Geo,
        mat: Material,
        private max: number,
        private thick = 0.05
    ) {
        this.mesh = new InstancedMesh(geo, mat, max);
        this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        this.mesh.castShadow = true;
        this.mesh.frustumCulled = false;
        this.list = Array.from({ length: max }, () => null);
        for (let i = 0; i < max; i++) {
            this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
            this.mesh.setColorAt(i, new Color("#fff"));
        }
        scene.add(this.mesh);
    }
    /** `flat` pieces settle like a coin. */
    add(
        p: Vector3,
        v: Vector3,
        o: { size?: number | Vector3; color?: Color; life?: number; flat?: boolean; spin?: number } = {}
    ) {
        const i = this.next++ % this.max;
        this.list[i] = {
            p: p.clone(),
            v: v.clone(),
            q: new Quaternion().setFromEuler(
                new Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)
            ),
            axis: new Vector3(
                Math.random() - 0.5,
                Math.random() - 0.5,
                Math.random() - 0.5
            ).normalize(),
            spin: o.spin ?? 6 + Math.random() * 14,
            size: o.size instanceof Vector3 ? o.size : new Vector3().setScalar(o.size ?? 1),
            life: o.life ?? 3,
            rest: false,
            flat: !!o.flat
        };
        if (o.color) {
            this.mesh.setColorAt(i, o.color);
            this.mesh.instanceColor!.needsUpdate = true;
        }
    }
    clear() {
        this.list.fill(null);
    }
    update(dt: number) {
        const s = new Vector3();
        this.list.forEach((b, i) => {
            if (!b || (b.life -= dt) <= 0) {
                this.list[i] = null;
                this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
                return;
            }
            if (!b.rest) {
                b.v.y -= this.gravity * dt;
                b.p.addScaledVector(b.v, dt);
                b.q.premultiply(this.dq.setFromAxisAngle(b.axis, b.spin * dt));
                const on = Math.hypot(b.p.x, b.p.z) < TABLE.radius,
                    y = this.thick * b.size.y;
                if (on && b.p.y < y && b.p.y > -0.6 && b.v.y < 0) {
                    b.p.y = y;
                    b.v.set(b.v.x * 0.6, -b.v.y * 0.38, b.v.z * 0.6);
                    b.spin *= 0.6;
                    if (b.v.y < 0.9) {
                        b.rest = true;
                        if (b.flat) b.q.setFromAxisAngle(UP, Math.random() * 6);
                    }
                }
            }
            this.mesh.setMatrixAt(
                i,
                this.m.compose(b.p, b.q, s.copy(b.size).multiplyScalar(Math.min(1, b.life * 4)))
            );
        });
        this.mesh.instanceMatrix.needsUpdate = true;
    }
}
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
