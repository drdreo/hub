/**
 * Stone, veneer and floor, baked once by the graphics card: a second of work for the processor, a blink for the shader.
 * The colour of onyx is kept the way it looks with a lamp behind it. Without one the table shader turns it down.
 */
import {
    LinearFilter,
    LinearMipmapLinearFilter,
    Mesh,
    MirroredRepeatWrapping,
    NoColorSpace,
    OrthographicCamera,
    PlaneGeometry,
    RepeatWrapping,
    Scene,
    ShaderMaterial,
    SRGBColorSpace,
    WebGLRenderTarget,
    type IUniform,
    type Texture,
    type WebGLRenderer
} from "three";
import { mix, picture } from "../kit.ts";
import { RING, slot } from "../ring.ts";

/** The table is an octagon with a flat side towards everybody. This is the distance from the middle to a side. */
export const SIDE = 4.95;
/** Half the width of the pictures of the table, in units. The corners reach 5.36. */
export const HALF = 5.4;

const NOISE = `precision highp float;varying vec2 v;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
/** Honey onyx: it grew in layers, so it is all bands, folded a little, with rust where water got in. */
vec3 onyx(vec2 p){
vec2 q=vec2(fbm(p*.62),fbm(p*.62+5.2));
float s=p.y*.85+p.x*.22+1.9*fbm(p*.42+q*1.3);
float wide=n(vec2(s*2.6,3.)),fine=n(vec2(s*11.,8.)),hair=n(vec2(s*37.,1.)),milk=fbm(p*1.7+q*2.4);
float k=clamp(wide*.62+fine*.24+hair*.1+(milk-.45)*.75,0.,1.);
vec3 c=mix(vec3(.40,.105,.018),vec3(.90,.40,.085),smoothstep(.05,.42,k));
c=mix(c,vec3(1.,.64,.25),smoothstep(.42,.95,k));
float rust=(1.-smoothstep(.0,.035,abs(fbm(p*.8+q*2.+11.)-.5)))*smoothstep(.35,.7,n(p*1.3+4.));
c*=1.-.5*rust*vec3(.55,.85,1.);
float white=(1.-smoothstep(.0,.03,abs(fine-.5)))*smoothstep(.5,.8,milk+.2);
return c+white*vec3(.06,.07,.05);}
/** Mahogany with the figure of a crotch cut: feathers from a middle line. */
vec3 veneer(vec2 p){
float f=fbm(vec2(p.x*1.1,p.y*.5)+3.),g=n(vec2(p.x*9.+f*7.,p.y*.7)),pore=n(vec2(p.x*90.,p.y*5.));
float k=.5+.5*sin(p.x*7.+f*13.);
return mix(vec3(.052,.011,.005),vec3(.23,.062,.022),clamp(k*.55+g*.35+f*.25-.12,0.,1.))*(.8+.28*pore);}
`;

export interface Baked {
    texture: Texture;
    dispose(): void;
}
export function bake(
    r: WebGLRenderer,
    w: number,
    h: number,
    body: string,
    o: { colour?: boolean; wrap?: "mirror" | "repeat"; uniforms?: Record<string, IUniform> } = {}
): Baked {
    const t = new WebGLRenderTarget(w, h, {
            depthBuffer: false,
            generateMipmaps: true,
            minFilter: LinearMipmapLinearFilter,
            magFilter: LinearFilter,
            anisotropy: 8,
            colorSpace: o.colour === false ? NoColorSpace : SRGBColorSpace
        }),
        wrap = o.wrap === "mirror" ? MirroredRepeatWrapping : RepeatWrapping;
    if (o.wrap) t.texture.wrapS = t.texture.wrapT = wrap;
    const m = new ShaderMaterial({
            uniforms: o.uniforms ?? {},
            depthTest: false,
            depthWrite: false,
            vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
            fragmentShader: NOISE + body
        }),
        quad = new Mesh(new PlaneGeometry(2, 2), m),
        s = new Scene(),
        was = r.getRenderTarget();
    quad.frustumCulled = false;
    s.add(quad);
    r.setRenderTarget(t);
    r.render(s, new OrthographicCamera());
    r.setRenderTarget(was);
    quad.geometry.dispose();
    m.dispose();
    return { texture: t.texture, dispose: () => t.dispose() };
}

/** Numbers of our own, sawn from sheet brass: one width of stroke, square ends, circles from a compass. */
function digit(g: CanvasRenderingContext2D, d: string) {
    const P = Math.PI;
    g.beginPath();
    if (d === "0") {
        g.arc(0.3, 0.3, 0.205, P, 0);
        g.lineTo(0.505, 0.7);
        g.arc(0.3, 0.7, 0.205, 0, P);
        g.closePath();
    } else if (d === "1") {
        g.moveTo(0.0, 0.3);
        g.lineTo(0.235, 0.12);
        g.lineTo(0.235, 1);
    } else if (d === "2") {
        g.arc(0.3, 0.3, 0.205, P, P * 2.17);
        g.lineTo(0.12, 0.905);
        g.lineTo(0.56, 0.905);
    } else if (d === "3") {
        g.moveTo(0.06, 0.095);
        g.lineTo(0.46, 0.095);
        g.lineTo(0.25, 0.44);
        g.arc(0.28, 0.685, 0.22, -P * 0.42, P * 0.86);
    } else if (d === "4") {
        g.moveTo(0.38, 0);
        g.lineTo(0.08, 0.7);
        g.lineTo(0.62, 0.7);
        g.moveTo(0.44, 0.42);
        g.lineTo(0.44, 1);
    } else if (d === "5") {
        g.moveTo(0.52, 0.095);
        g.lineTo(0.16, 0.095);
        g.lineTo(0.13, 0.5);
        g.arc(0.29, 0.685, 0.22, -P * 0.7, P * 0.86);
    } else if (d === "6" || d === "9") {
        g.save();
        if (d === "9") {
            g.translate(0.6, 1);
            g.rotate(P);
        }
        g.arc(0.3, 0.69, 0.215, 0, P * 2);
        g.moveTo(0.107, 0.6);
        g.lineTo(0.38, 0);
        g.restore();
    } else if (d === "7") {
        g.moveTo(0.05, 0.095);
        g.lineTo(0.5, 0.095);
        g.lineTo(0.2, 1);
    } else {
        g.arc(0.3, 0.275, 0.18, 0, P * 2);
        g.closePath();
        g.moveTo(0.52, 0.69);
        g.arc(0.3, 0.69, 0.22, 0, P * 2);
    }
    g.stroke();
}
const WIDE: Record<string, number> = { "1": 0.36 };
export function number(g: CanvasRenderingContext2D, n: number, x: number, y: number, h: number) {
    const s = String(n),
        gap = 0.075,
        w = [...s].reduce((a, c) => a + (WIDE[c] ?? 0.6), 0) + gap * (s.length - 1);
    g.save();
    g.translate(x, y);
    // They lie flat and are seen from the side, so they are drawn taller than they should look.
    g.scale(h * 0.92, h);
    g.translate(-w / 2, -0.5);
    g.lineWidth = 0.19;
    g.lineCap = "butt";
    g.lineJoin = "miter";
    for (const c of s) {
        digit(g, c);
        g.translate((WIDE[c] ?? 0.6) + gap, 0);
    }
    g.restore();
}

/** What is metal (red), what is onyx (green) and what is black glass (blue), seen from above. */
export function plan(px: number) {
    const t = picture(px, px, g => {
        const C = px / 2,
            U = px / HALF / 2,
            brass = "#f00";
        g.fillStyle = "#000";
        g.fillRect(0, 0, px, px);
        g.strokeStyle = brass;
        // Brass lies round every pane and holds it.
        for (let n = 0; n <= 15; n++) {
            slot(g, n, C, U, -0.035);
            g.fillStyle = brass;
            g.fill();
        }
        for (let n = 0; n <= 15; n++) {
            slot(g, n, C, U, 0.025);
            g.fillStyle = "#0f0";
            g.fill();
        }
        // From ten up black glass cuts teeth into the light, two rows of squares.
        g.fillStyle = "#00f";
        const sq = RING.step / 8,
            deep = 0.17;
        for (let n = 10; n <= 15; n++)
            for (let i = 0; i < 16; i++) {
                const a = RING.at(n - 0.5) + (i >> 1) * sq,
                    row = i & 1;
                if ((((i >> 1) + row) & 1) === 0) continue;
                const o = RING.out - 0.025 - row * deep;
                g.beginPath();
                g.arc(C, C, o * U, a, a + sq);
                g.arc(C, C, (o - deep) * U, a + sq, a, true);
                g.fill();
            }
        for (let n = 0; n <= 15; n++) {
            const bad = n > 9,
                out = RING.out - (bad ? 0.33 : 0),
                R = (RING.inner(n) + out) / 2,
                a = RING.at(n);
            number(g, n, C + Math.cos(a) * R * U, C + Math.sin(a) * R * U, mix(0.66, 0.98, n / 15) * U);
        }
        // A closed line of brass round the ring and one where the light has a pause.
        g.lineWidth = 0.05 * U;
        g.beginPath();
        g.arc(C, C, (RING.out + 0.03) * U, 0, Math.PI * 2);
        g.stroke();
        g.lineWidth = 0.045 * U;
        g.beginPath();
        g.arc(C, C, 3.99 * U, RING.at(15.5), RING.at(-0.5) + Math.PI * 2);
        g.stroke();
        // House rules, small.
        g.fillStyle = brass;
        g.textAlign = "center";
        g.textBaseline = "middle";
        (g as { letterSpacing?: string }).letterSpacing = `${0.07 * U}px`;
        g.font = `700 ${0.21 * U}px Futura, 'Century Gothic', 'Avenir Next', 'Trebuchet MS', sans-serif`;
        g.fillText("NUR BARES", C - 0.3 * U, C + 4.4 * U);
    });
    t.colorSpace = NoColorSpace;
    t.flipY = false;
    return t;
}

const PLACE = `uniform sampler2D plan;
void main(){vec2 p=(v*2.-1.)*${HALF.toFixed(2)};vec3 m=texture2D(plan,v).rgb;float r=length(p);`;

/** Colour of the table top. Alpha is 1 where a lamp can shine through. */
export const TOP_COLOUR = `${PLACE}
float step_=${RING.step.toFixed(6)},s=mod(atan(p.y,p.x)-${RING.from.toFixed(6)}+step_*.5,6.2831853)/step_,i=floor(s);
float a=${RING.from.toFixed(6)}+i*step_;
// Every pane is cut from the same block, and its neighbour is the other half of the cut.
vec2 u=vec2(cos(a),sin(a)),q=vec2(dot(p,vec2(-u.y,u.x)),dot(p,u)-4.2);
if(mod(i,2.)>.5)q.x=-q.x;
vec3 pane=onyx(q*1.25+vec2(floor(i*.5)*3.7+2.,floor(i*.5)*5.1));
if(i>9.5)pane=pow(max(pane,0.),vec3(1.,1.5,1.7))*vec3(1.,.36,.2)+vec3(.03,0.,0.);
// Green marble, nearly black, so calm that a die is the only thing on it.
float f=fbm(p*.7+3.),w=abs(fbm(p*.55+f*1.6+20.)-.5),w2=abs(fbm(p*1.5+f*2.+40.)-.5);
vec3 mar=mix(vec3(.006,.016,.012),vec3(.011,.030,.022),smoothstep(.3,.7,fbm(p*2.2+f*3.)));
mar+=vec3(.034,.060,.046)*((1.-smoothstep(0.,.016,w))*.75*smoothstep(.4,.65,n(p*.8))+(1.-smoothstep(0.,.012,w2))*.3*smoothstep(.45,.7,n(p*1.1+9.)));
// Outside the ring the octagon is veneered in eight pieces.
float o=atan(p.y,p.x)/.785398;vec2 z=vec2(fract(o)-.5,r);
vec3 c=r>4.86?veneer(vec2(abs(z.x)*5.+floor(o+4.)*1.7,r*1.4)):mar;
c=mix(c,pane,m.g);c=mix(c,vec3(.74,.50,.21),m.r);c=mix(c,vec3(.004),m.b);
gl_FragColor=vec4(max(c,0.),m.g);}`;
/** g roughness, b metal, as three.js wants it. */
export const TOP_GLOSS = `${PLACE}
float ro=.2+.1*fbm(p*3.);ro=mix(ro,.12,m.g+m.b);ro=mix(ro,.3+.12*n(p*vec2(3.,60.)),m.r);
// Decades of glasses, sleeves and dice.
ro+=.14*smoothstep(.45,.75,fbm(p*1.1+60.))*(1.-m.r);
gl_FragColor=vec4(1.,ro,m.r*.92,1.);}`;
/** A sheet of onyx, to be mirrored at its edges. */
export const SHEET = `void main(){gl_FragColor=vec4(onyx(v*vec2(3.6,2.7)+vec2(31.,17.)),1.);}`;
export const VENEER = `void main(){
vec2 p=v*vec2(1.6,2.);float e=smoothstep(0.,.12,v.x)*(1.-smoothstep(.88,1.,v.x))*smoothstep(0.,.1,v.y)*(1.-smoothstep(.9,1.,v.y));
vec3 a=veneer(p+7.),b=veneer(vec2(1.6-p.x,2.-p.y)*.9+19.);gl_FragColor=vec4(mix(b,a,e),1.);}`;
/** Eight by eight tiles, white and black, no two alike. */
export const FLOOR = `void main(){
vec2 t=v*8.,i=floor(t),f=t-i;float black=mod(i.x+i.y,2.);
float a=h(i+3.)*6.28;mat2 m=mat2(cos(a),-sin(a),sin(a),cos(a));vec2 p=m*(f-.5)*1.6+i*7.7;
float w=fbm(p*1.1),l=abs(fbm(p*1.2+w*2.4)-.5),l2=abs(fbm(p*2.7+w*1.7+9.)-.5);
vec3 white=mix(vec3(.36,.35,.32),vec3(.22,.22,.21),smoothstep(.35,.7,w))-(1.-smoothstep(0.,.03,l))*vec3(.12,.115,.10)-(1.-smoothstep(0.,.02,l2))*.06;
vec3 dark=vec3(.010,.013,.012)+(1.-smoothstep(0.,.02,l))*vec3(.10,.12,.11)*n(p*2.)+(1.-smoothstep(0.,.012,l2))*.03;
vec3 c=mix(white,dark,black)*(.86+.28*h(i+11.));
float e=min(min(f.x,1.-f.x),min(f.y,1.-f.y));c*=mix(.35,1.,smoothstep(.006,.016,e));
gl_FragColor=vec4(max(c,0.),1.);}`;
