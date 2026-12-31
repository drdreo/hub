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
    Vector4
} from "three";
import { BARS, TRAM, WALL, WIN } from "./prints.ts";
import { MUG } from "./top.ts";

const f = (n: number) => n.toFixed(3);

export class Outside {
    /** Front of the tram in x (it drives to the left), its light, the time, the street lamp. */
    readonly tram = { value: new Vector4(40, 0, 0, 0.1) };
    /** Lamp light through the beer: strength, and where the beer stands. */
    readonly beer = { value: 1 };
    readonly power = { value: 1 };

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
sum+=vec3(1.,.42,.05)*material.diffuseColor*uBeer*(exp(-r*r*16.)*1.5+exp(-pow((r-.3)*13.,2.))*.7);}
reflectedLight.directDiffuse+=sum;}`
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
// Drops that stay.
for(int k=0;k<2;k++){float s=k==0?3.4:7.;vec2 g=p*s,i=floor(g),q=fract(g)-.5;float a=h(i+float(k)*7.);
vec2 c=(vec2(h(i+3.),h(i+9.))-.5)*.5;float R=.1+.24*a*a,d=length((q-c)*vec2(1.,.86));
if(a>.5&&d<R){off-=(q-c)*(k==0?.5:.2);rim+=smoothstep(R,R*.5,d)*.5-.28;}}
// Drops that have had enough and run.
float col=floor(p.x*2.6),a=h(vec2(col,1.)),x=(fract(p.x*2.6)-.5)/2.6;
float path=sin(p.y*3.+a*40.)*.05+sin(p.y*7.3+a*9.)*.02;
float y=size.y-mod(t*(.25+a*.55)+a*31.,size.y*1.9);
float dx=x-path,trail=smoothstep(.055,.015,abs(dx))*step(y,p.y)*smoothstep(3.2,0.,p.y-y);
off.x-=dx*trail*4.;rim+=trail*.1;
float D=length(vec2(dx,(p.y-y)*.7));if(D<.085){off-=vec2(dx,p.y-y)*2.6;rim+=.25*smoothstep(.085,.03,D);}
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
