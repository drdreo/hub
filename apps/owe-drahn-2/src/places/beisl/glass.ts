/**
 * The window in the rain, and what comes in through it. The same few numbers drive the picture on the glass and the
 * light on every surface of the room, so when the tram drags its windows past, the table gets them too.
 */
import {
    PlaneGeometry,
    ShaderMaterial,
    Mesh,
    type MeshStandardMaterial,
    type Texture,
    Vector2,
    Vector3,
    Vector4
} from "three";
import { BARS, TRAM, WALL, WIN } from "./prints.ts";
import { RING } from "../ring.ts";
import { MUG } from "./top.ts";

const f = (n: number) => n.toFixed(3);

export class Outside {
    /** Front of the tram in x (it drives to the left), its light, the time, the street lamp. */
    readonly tram = { value: new Vector4(40, 0, 0, 0.1) };
    /** Lamp light through the beer: strength, and where the beer stands. */
    readonly beer = { value: 1 };
    readonly power = { value: 1 };
    /** Count, light, time. */
    readonly count = { value: new Vector3() };

    /** Teaches a material to catch the light from the street. */
    lit<M extends MeshStandardMaterial>(m: M): M {
        m.onBeforeCompile = s => {
            Object.assign(s.uniforms, { uTram: this.tram, uBeer: this.beer });
            s.vertexShader = s.vertexShader
                .replace("#include <common>", "#include <common>\nvarying vec3 vW;")
                .replace(
                    "#include <project_vertex>",
                    `#include <project_vertex>
vec4 wp=vec4(transformed,1.);
#ifdef USE_INSTANCING
wp=instanceMatrix*wp;
#endif
vW=(modelMatrix*wp).xyz;`
                );
            s.fragmentShader = s.fragmentShader
                .replace(
                    "#include <common>",
                    `#include <common>
varying vec3 vW;uniform vec4 uTram;uniform float uBeer;
float pane(vec3 S,vec3 P){
vec2 q=S.xy+(P.xy-S.xy)*((${f(WALL)}-S.z)/(P.z-S.z));
vec2 e=smoothstep(vec2(${f(WIN.x0)},${f(WIN.y0)})-.14,vec2(${f(WIN.x0)},${f(WIN.y0)})+.14,q)*(1.-smoothstep(vec2(${f(WIN.x1)},${f(WIN.y1)})-.14,vec2(${f(WIN.x1)},${f(WIN.y1)})+.14,q));
float b=smoothstep(.03,.2,min(min(abs(q.x-${f(BARS.x[0]!)}),abs(q.x-${f(BARS.x[1]!)})),abs(q.y-${f(BARS.y)})));
float rain=.78+.22*sin(q.x*9.+sin(q.y*5.+uTram.z*1.3)*1.4)*sin(q.y*7.-uTram.z*2.);
return e.x*e.y*b*rain;}
vec3 street(vec3 S,vec3 C,vec3 P,vec3 n,vec3 flat_,float rough,vec3 albedo,vec3 v){
vec3 l=normalize((viewMatrix*vec4(S-P,0.)).xyz);
float d=max(mix(dot(flat_,l),dot(n,l),.6),0.);
float g=1.-rough;float s=pow(max(dot(n,normalize(l+v)),0.),mix(14.,420.,g*g))*g*g*1.7;
return C*pane(S,P)*(albedo*d+s);}`
                )
                .replace(
                    "#include <lights_fragment_end>",
                    `#include <lights_fragment_end>
if(vW.z>${f(WALL + 0.12)}){
vec3 vv=normalize(vViewPosition);
vec3 sum=street(vec3(7.5,9.2,-22.),vec3(.62,.95,.92)*uTram.w,vW,normal,nonPerturbedNormal,material.roughness,material.diffuseColor,vv);
if(uTram.y>.001){
sum+=street(vec3(uTram.x+.6,5.4,-15.5),vec3(1.,.86,.6)*uTram.y*1.5,vW,normal,nonPerturbedNormal,material.roughness,material.diffuseColor,vv);
for(int i=0;i<3;i++)sum+=street(vec3(uTram.x+4.4+float(i)*4.3,6.6,-15.5),vec3(1.,.66,.3)*uTram.y,vW,normal,nonPerturbedNormal,material.roughness,material.diffuseColor,vv);
}
if(abs(vW.y)<.05){vec2 c=vW.xz-vec2(${f(MUG.x + 0.02)},${f(MUG.z + 0.62)});c.y*=.62;float r=length(c);
sum+=vec3(1.,.42,.05)*material.diffuseColor*uBeer*(exp(-r*r*16.)*1.5+exp(-(r-.3)*(r-.3)*169.)*.7);}
reflectedLight.directDiffuse+=sum;}`
                );
        };
        return m;
    }

    /**
     * The count in the table. A slot that is on turns over: the field lights up and the number changes sides, burnt
     * into honey up to nine, bone in blood red from ten. The light stays below white, so the numbers keep their shape.
     */
    ring<M extends MeshStandardMaterial>(m: M): M {
        this.lit(m);
        const light = m.onBeforeCompile;
        m.onBeforeCompile = (s, r) => {
            light(s, r);
            Object.assign(s.uniforms, { uCount: this.count });
            s.fragmentShader = s.fragmentShader
                .replace("#include <common>", "#include <common>\nuniform vec3 uCount;")
                .replace(
                    "#include <opaque_fragment>",
                    `{
float r=length(vW.xz),s=mod(atan(vW.z,vW.x)-${f(RING.from - RING.step / 2)},6.2831853)/${f(RING.step)},i=floor(s),inner=4.02-.5*i/15.;
float on=clamp(uCount.x-i+1.,0.,1.)*smoothstep(0.,.3,uCount.y);
if(i>.5&&i<15.5&&on>0.){
float e=min(min(r-inner,4.84-r),min(fract(s),1.-fract(s))*${f(RING.step)}*r);
float num=smoothstep(.3,.7,texture2D(roughnessMap,vRoughnessMapUv).b);
float grain=clamp(dot(diffuseColor.rgb,vec3(.3,.6,.1))/.075,.55,1.5),now=1.-clamp(abs(uCount.x-i),0.,1.);
float rim=1.-smoothstep(.02,.3,e),breath=.97+.03*sin(uCount.z*1.7+i);
vec3 c=i<9.5?mix(vec3(.95,.31,.035)*mix(1.,grain,.85)*(.84+.3*rim+.3*now),vec3(.035,.014,.006),num)
:mix(vec3(.4,.014,.007)*mix(1.,grain,.2)*(.85+.25*rim+.12*now),vec3(1.5,1.2,.82),num);
outgoingLight=mix(outgoingLight,c*uCount.y*breath,on*smoothstep(.015,.05,e));
}}
#include <opaque_fragment>`
                );
        };
        return m;
    }

    window(map: Texture) {
        const w = WIN.x1 - WIN.x0,
            h = WIN.y1 - WIN.y0,
            m = new Mesh(
                new PlaneGeometry(w, h),
                new ShaderMaterial({
                    uniforms: {
                        map: { value: map },
                        uTram: this.tram,
                        power: this.power,
                        size: { value: new Vector2(w, h) }
                    },
                    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
                    fragmentShader: `varying vec2 v;uniform sampler2D map;uniform vec4 uTram;uniform float power;uniform vec2 size;
float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
void main(){
vec2 p=v*size;float lod=max(0.,log2(155.*fwidth(p.x))-.4);float t=uTram.z;vec2 off=vec2(0.);float rim=0.;
bool rain=p.y<${f(BARS.y - WIN.y0)};
if(rain){
// Drops that stay: a lens each, soft at the edge, so that nothing behind them is torn.
for(int k=0;k<2;k++){float s=k==0?1.9:4.1;vec2 g=p*s,i=floor(g),q=fract(g)-.5;float a=h(i+float(k)*7.);
if(a<.45)continue;
vec2 c=(vec2(h(i+3.),h(i+9.))-.5)*.44,o=(q-c)*vec2(1.,.84);float R=.1+.15*a*a,d=length(o)/R,b=smoothstep(1.,.35,d);
off-=o/s*b*.55;rim+=b*(.16*smoothstep(-.6,.9,o.y/R*-1.)-.05)+smoothstep(.72,.9,d)*smoothstep(1.05,.9,d)*-.13;}
// Drops that have had enough and run.
float col=floor(p.x*1.7),a=h(vec2(col,1.)),x=(fract(p.x*1.7)-.5)/1.7;
float path=sin(p.y*3.+a*40.)*.05+sin(p.y*7.3+a*9.)*.02;
float y=size.y-mod(t*(.25+a*.55)+a*31.,size.y*1.9);
float dx=x-path,trail=smoothstep(.06,.0,abs(dx))*smoothstep(y-.02,y+.08,p.y)*smoothstep(3.2,0.,p.y-y);
off.x-=dx*trail*.9;rim+=trail*.09;
float D=smoothstep(.1,.02,length(vec2(dx,(p.y-y)*.7)));off-=vec2(dx,p.y-y)*D*.8;rim+=.22*D;
// Somebody wiped where there is something to read: the shop across the road, and the number of the tram.
float w=${f(WIN.x0)}+p.x-uTram.x;
float wiped=max(smoothstep(2.8,2.5,p.x)*smoothstep(1.65,1.8,p.y)*smoothstep(2.45,2.3,p.y),smoothstep(.95,1.15,w)*smoothstep(2.35,2.15,w)*smoothstep(.5,.65,p.y)*smoothstep(1.7,1.55,p.y));
off*=1.-wiped;rim*=1.-wiped*.8;
}
vec2 q=clamp(p+off,vec2(.02),size-.02);
vec3 c=textureLod(map,vec2(q.x/size.x,.5+.5*q.y/size.y),lod).rgb;
c*=rain?.95:.34+uTram.y*.5;
float wx=q.x+${f(WIN.x0)},wy=q.y+${f(WIN.y0)};
vec2 T=vec2((wx-uTram.x)/${f(TRAM.long)},(wy-${f(TRAM.y0)})/${f(TRAM.y1 - TRAM.y0)});
if(rain&&T.x>0.&&T.x<1.&&T.y>0.&&T.y<1.){vec4 r=textureLod(map,vec2(T.x,.25+T.y*.25),max(0.,lod-1.));
float lum=dot(r.rgb,vec3(.3,.6,.1));c=mix(c,r.rgb*(.5+lum*lum*1.25),r.a);}
c*=1.+rim;
// Headlight glare on the wet pane, before and beside it.
if(rain)c+=vec3(1.,.8,.5)*uTram.y*.2*exp(-abs(wx-uTram.x)*.9);
// The gold letters face the street. We are the ones inside.
vec2 L=vec2((v.x-.03)/.94,(p.y-2.3)/1.45);
if(L.x>0.&&L.x<1.&&L.y>0.&&L.y<1.){float g=texture2D(map,vec2(L.x,L.y*.25)).a;c=mix(c,vec3(.78,.5,.16)*(.14+.62*power),g*.9);}
gl_FragColor=vec4(c,1.);}`
                })
            );
        m.position.set((WIN.x0 + WIN.x1) / 2, (WIN.y0 + WIN.y1) / 2, WALL + 0.01);
        return m;
    }
}
