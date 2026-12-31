/** What the game leaves on the table: rings under the cup, dents and prints of the die. They stay the whole evening. */
import {
    CustomBlending,
    DstColorFactor,
    Group,
    InstancedBufferAttribute,
    InstancedMesh,
    Object3D,
    PlaneGeometry,
    RingGeometry,
    ShaderMaterial,
    Vector3,
    Vector4,
    ZeroFactor,
    type BufferGeometry
} from "three";

export interface Wear {
    /** What is left of the light under the ring of a cup, per colour. Over 1: it shines there. */
    cup: readonly [number, number, number];
    /** The same for the die. */
    die: readonly [number, number, number];
    /** 0..1: how much of it is still there once it is dry. 1 on wood, 0 on stone. */ stays: number;
    /** Seconds until it is dry. */ dry: number;
    /** A thin film instead of a soaked stain: half as wide, with an edge that catches the light, per colour. */
    film?: readonly [number, number, number];
}
const PLAIN: Wear = { cup: [0.5, 0.36, 0.26], die: [0.5, 0.4, 0.32], stays: 1, dry: 7 };

const VERTEX = `attribute vec4 mark;varying vec2 q,flr;varying vec4 m;
void main(){q=uv*2.-1.;m=mark;vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);flr=w.xz;gl_Position=projectionMatrix*viewMatrix*w;}`;
// m: seed, strength, when, number of the mark. The pixel below is multiplied, so light and dark on the table stay true.
const COMMON = `uniform float now,last,many;uniform vec4 col;uniform float dry;varying vec2 q,flr;varying vec4 m;
float sq(float x){return x*x;}
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}
float left(){float wet=1.-smoothstep(0.,dry,now-m.z),old=mix(1.,.16,smoothstep(many*.12,many*.6,last-m.w));
 // Numbers have to stay readable.
 return mix(col.a*old,1.,wet)*m.y*mix(1.,.45,smoothstep(3.3,3.7,length(flr)))*(1.-smoothstep(4.7,4.85,length(flr)));}
float wetness(){return 1.-smoothstep(0.,dry,now-m.z);}`;
const CUP = `${COMMON}uniform vec4 film;
void main(){float r=length(q);vec2 s=q*2.3+m.x*17.;float n=vn(s),f=vn(q*9.+m.x*31.),px=fwidth(r);
 float d=r-.86-.014*(n-.5),w=max((.017+.02*f)*mix(1.,.5,film.a),px*.8);
 // Liquid creeps to the edge and dries there: hard outside, soft inside. The leather is thick, so there are two of them.
 float edge=exp(-sq(d/(d>0.?w*.6:w*1.5))),in_=exp(-sq((d+.085)/max(.014,px*.7)))*.5;
 float k=(edge+in_)*smoothstep(.16,.5,n)*(.55+.6*f);
 // Where it was wettest a bit ran out.
 float run=smoothstep(.7,.86,vn(q*3.1+m.x*7.))*exp(-sq((d-.035)/.05))*.55;
 float wet=wetness()*exp(-sq((d+.02)/.075))*mix(.6,.22,film.a);
 k=clamp((k+run+wet)*left(),0.,1.);
 float rim=film.a*exp(-sq((d-.03)/max(.011,px*.8)))*smoothstep(.2,.6,n)*left();
 if(k+rim<.004)discard;gl_FragColor=vec4(mix(vec3(1.),col.rgb,k)*mix(vec3(1.),film.rgb,rim),1.);}`;
const DIE = `${COMMON}
float dot_(vec2 a,float px){return 1.-smoothstep(.1,.1+max(.05,px),length(q-a));}
void main(){float px=max(fwidth(q.x),fwidth(q.y)),k,lit=0.;
 if(m.x<1.){
  // A nick from a corner: a small wedge, dark inside, with a bright lip.
  float w=.34*(1.-abs(q.x))*(.6+.6*vn(q*5.+m.x*40.));k=1.-smoothstep(w*.5,w+px,abs(q.y+.12*q.x*q.x));k*=step(abs(q.x),1.)*1.15;
  lit=(1.-smoothstep(0.,.16+px,abs(q.y+w+.1)))*(1.-abs(q.x))*.4;
 }else{
  // The print of the side it lies on: corners first, then edges, then the holes.
  float n=floor(m.x),g=vn(q*3.+m.w*3.7),e=max(abs(q.x),abs(q.y)),c=length(max(abs(q)-.62,0.));
  k=exp(-sq((e-.8)/max(.07,px)))*smoothstep(.3,.7,g)*.75*step(c,.3)+exp(-sq(length(abs(q)-.72)/.13))*.9;
  float o=.42,p=0.;
  if(mod(n,2.)>.5)p+=dot_(vec2(0.),px);
  if(n>1.5)p+=dot_(vec2(o),px)+dot_(vec2(-o),px);
  if(n>3.5)p+=dot_(vec2(o,-o),px)+dot_(vec2(-o,o),px);
  if(n>5.5)p+=dot_(vec2(o,0.),px)+dot_(vec2(-o,0.),px);
  k+=p*.7;
 }
 float l=left();k=clamp(k*l,0.,1.);lit*=l;if(k+lit<.004)discard;gl_FragColor=vec4(mix(vec3(1.),col.rgb,k)+lit,1.);}`;

const P = new Object3D(),
    /** Below the die: thin enough to never flicker, high enough to lie on every table. */ Y = 0.004;

class Sheet {
    readonly mesh: InstancedMesh<BufferGeometry, ShaderMaterial>;
    private readonly mark: InstancedBufferAttribute;
    private n = 0;
    constructor(
        geometry: BufferGeometry,
        fragmentShader: string,
        private readonly max: number
    ) {
        this.mark = new InstancedBufferAttribute(new Float32Array(max * 4), 4);
        geometry.setAttribute("mark", this.mark);
        this.mesh = new InstancedMesh(
            geometry,
            new ShaderMaterial({
                uniforms: {
                    now: { value: 0 },
                    last: { value: 0 },
                    many: { value: max },
                    dry: { value: 1 },
                    col: { value: new Vector4(1, 1, 1, 1) },
                    film: { value: new Vector4(1, 1, 1, 0) }
                },
                vertexShader: VERTEX,
                fragmentShader,
                transparent: true,
                depthWrite: false,
                blending: CustomBlending,
                blendSrc: DstColorFactor,
                blendDst: ZeroFactor,
                polygonOffset: true,
                polygonOffsetFactor: -2
            }),
            max
        );
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 1;
        this.mesh.count = 0;
    }
    set(name: "now" | "last" | "dry", v: number) {
        this.mesh.material.uniforms[name]!.value = v;
    }
    dress(c: Wear["cup"], w: Wear) {
        (this.mesh.material.uniforms["col"]!.value as Vector4).set(...c, w.stays);
        (this.mesh.material.uniforms["film"]!.value as Vector4).set(
            ...(w.film ?? ([1, 1, 1] as const)),
            w.film ? 1 : 0
        );
        this.set("dry", w.dry);
    }
    add(at: Vector3, yaw: number, size: number, seed: number, strength: number, now: number) {
        const i = this.n % this.max;
        P.position.set(at.x, Y, at.z);
        P.rotation.set(0, yaw, 0);
        P.scale.setScalar(size);
        P.updateMatrix();
        this.mesh.setMatrixAt(i, P.matrix);
        this.mark.setXYZW(i, seed, strength, now, this.n++);
        this.set("last", this.n);
        this.mark.needsUpdate = this.mesh.instanceMatrix.needsUpdate = true;
        this.mesh.count = Math.min(this.n, this.max);
    }
    clear() {
        this.n = this.mesh.count = 0;
    }
}

export class Traces {
    readonly root = new Group();
    private readonly cups: Sheet;
    private readonly dice: Sheet;
    private now = 0;
    constructor(low: boolean) {
        // Only where the ring is: thirty full squares would cost a phone too much.
        this.cups = new Sheet(
            new RingGeometry(0.7, 1, low ? 40 : 64).rotateX(-Math.PI / 2),
            CUP,
            low ? 22 : 40
        );
        this.dice = new Sheet(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), DIE, low ? 70 : 140);
        this.root.add(this.cups.mesh, this.dice.mesh);
        this.dress();
    }
    /** Another table: it has none of the old marks, and takes new ones in its own way. */
    dress(w: Wear = PLAIN) {
        this.cups.clear();
        this.dice.clear();
        this.cups.dress(w.cup, w);
        this.dice.dress(w.die, w);
    }
    /** `r`: radius of the mouth. `hard` 0..1. */
    cup(at: Vector3, r: number, hard: number) {
        this.cups.add(at, Math.random() * 6.3, r / 0.84, Math.random() * 9, 0.7 + 0.3 * hard, this.now);
    }
    /** The die hit the table with a corner. */
    nick(at: Vector3, hard: number) {
        const size = 0.13 + 0.2 * hard;
        this.dice.add(at, Math.random() * 6.3, size, Math.random() * 0.99, 0.5 + 0.5 * hard, this.now);
    }
    /** It came to rest. `under`: the number on its lower side. */
    print(at: Vector3, yaw: number, size: number, under: number, hard: number) {
        this.dice.add(at, yaw, size * 0.56, under, 0.55 + 0.45 * hard, this.now);
    }
    tick(t: number) {
        this.now = t;
        this.cups.set("now", t);
        this.dice.set("now", t);
    }
}
