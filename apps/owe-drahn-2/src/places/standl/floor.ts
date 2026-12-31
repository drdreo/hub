/**
 * The square: wet granite setts in arcs, a road, a zebra crossing. One material without lights: the wet ground works
 * out for itself what it mirrors, so the stand lies on it in long streaks for the price of a few multiplications.
 */
import {
    Color,
    DataTexture,
    LinearFilter,
    LinearMipmapLinearFilter,
    Mesh,
    PlaneGeometry,
    RepeatWrapping,
    RGBAFormat,
    ShaderMaterial,
    Vector3
} from "three";
import { clamp, noise, smooth } from "../kit.ts";

export const GROUND = -2.7;

/** Segmentbogen: small setts laid in arcs, as all over Vienna. RG slope, B height, A tone. Repeats. */
function setts(px: number) {
    const cols = 14,
        rows = 16,
        h = new Float32Array(px * px),
        d = new Uint8Array(px * px * 4),
        cell = (a: number, b: number, k: number) => {
            const v = Math.sin(a * 127.1 + b * 311.7 + k * 74.7) * 43758.5453;
            return v - Math.floor(v);
        };
    for (let y = 0, i = 0; y < px; y++)
        for (let x = 0; x < px; x++, i++) {
            const u = x / px,
                arc = (u * 2 - 1) ** 2 * 2.6,
                v = (y / px) * rows + arc + (noise(u * 30, (y / px) * 30) - 0.5) * 0.16,
                row = Math.floor(v),
                id = ((row % rows) + rows) % rows,
                w = u * cols + (id % 2) * 0.5 + (cell(id, 3, 1) - 0.5) * 0.3,
                col = Math.floor(w),
                cid = ((col % cols) + cols) % cols,
                fx = Math.abs(w - col - 0.5 + (cell(cid, id, 2) - 0.5) * 0.1),
                fy = Math.abs(v - row - 0.5 + (cell(cid, id, 3) - 0.5) * 0.1),
                // Rounded square with a worn head.
                e = Math.pow(fx ** 5 + fy ** 5, 1 / 5),
                gap = smooth(0.49, 0.37, e),
                head = 1 - (fx * fx + fy * fy) * 1.1,
                n = noise(u * 256, (y / px) * 256);
            h[i] =
                gap * (0.52 + head * 0.44 + n * 0.09) +
                gap *
                    ((cell(cid, id, 5) - 0.5) * (w - col - 0.5) +
                        (cell(cid, id, 6) - 0.5) * (v - row - 0.5)) *
                    0.5;
            d[i * 4 + 3] = clamp(0.25 + cell(cid, id, 7) * 0.6 + (n - 0.5) * 0.3) * 255;
        }
    const k = (px / 512) * 3.2;
    for (let y = 0, i = 0; y < px; y++)
        for (let x = 0; x < px; x++, i++) {
            const l = h[y * px + ((x + px - 1) % px)]!,
                r = h[y * px + ((x + 1) % px)]!,
                u = h[((y + px - 1) % px) * px + x]!,
                b = h[((y + 1) % px) * px + x]!;
            d[i * 4] = clamp(0.5 + (l - r) * k * 0.5) * 255;
            d[i * 4 + 1] = clamp(0.5 + (u - b) * k * 0.5) * 255;
            d[i * 4 + 2] = clamp(h[i]!) * 255;
        }
    const t = new DataTexture(d, px, px, RGBAFormat);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.magFilter = LinearFilter;
    t.minFilter = LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
}

export interface Floor {
    mesh: Mesh<PlaneGeometry, ShaderMaterial>;
    u: {
        power: { value: number };
        rods: { value: number };
        go: { value: Color };
        car: { value: Vector3 };
        dir: { value: Vector3 };
        carOn: { value: number };
        blink: { value: number };
        city: { value: number };
        /** Where the stand stands: x, front, size. */ stand: { value: Vector3 };
        /** The head of the traffic light. */ goAt: { value: Vector3 };
    };
}
export function floor(px: number, night: Color, shared: Pick<Floor["u"], "city" | "stand">): Floor {
    const u: Floor["u"] = {
            power: { value: 1 },
            rods: { value: 1 },
            go: { value: new Color() },
            car: { value: new Vector3(40, -2, -20) },
            dir: { value: new Vector3(0, 0, 1) },
            carOn: { value: 0 },
            blink: { value: 0 },
            ...shared,
            goAt: { value: new Vector3(5.9, 1.6, -9.8) }
        },
        material = new ShaderMaterial({
            uniforms: {
                map: { value: setts(px) },
                night: { value: night },
                uPower: u.power,
                uRods: u.rods,
                uGo: u.go,
                uCar: u.car,
                uDir: u.dir,
                uCarOn: u.carOn,
                uBlink: u.blink,
                uCity: u.city,
                uStand: u.stand,
                uGoAt: u.goAt
            },
            vertexShader: `varying vec3 w;void main(){vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}`,
            fragmentShader: `varying vec3 w;uniform sampler2D map;uniform vec3 night,uGo,uCar,uDir,uStand,uGoAt;uniform float uPower,uRods,uCarOn,uBlink,uCity;
float h(vec2 v){return fract(sin(dot(v,vec2(41.3,289.1)))*43758.5);}
float q(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float g1(float x,float w){return exp(-x*x/(w*w));}
void main(){
 vec2 p=w.xz;float R=length(p);
 float road=smoothstep(-13.4,-13.6,p.y)*smoothstep(-24.,-23.8,p.y);
 float kerb=smoothstep(.02,.0,abs(p.y+13.35)-.16);
 vec4 s=texture2D(map,p/6.4);
 float big=q(p*.33+7.)*.65+q(p*.9)*.35;
 float puddle=smoothstep(.50,.66,big);
 // The road is asphalt, patched more often than repaired.
 float grain=q(p*9.)*.5+q(p*23.)*.5;
 float fine=1./(1.+dot(fwidth(p),fwidth(p))*420.);
 vec2 sl=mix((s.rg-.5)*2.,vec2(grain-.5,q(p*17.)-.5)*.22*fine,max(road,kerb))*(.35+.65*fine);
 float height=mix(s.b,.55+.3*grain,max(road,kerb)),tone=mix(s.a,.35+.25*grain,road);
 float under=puddle*(1.-smoothstep(.62,.95,height)*.75);
 sl*=1.-.86*under;
 vec3 N=normalize(vec3(sl.x*.55,1.,sl.y*.55)),V=normalize(cameraPosition-w);
 vec3 alb=mix(vec3(.030,.034,.040),vec3(.105,.108,.112),tone);
 alb=mix(alb,vec3(.028,.030,.034),road);alb=mix(alb,vec3(.13,.13,.13),kerb);
 // Zebra crossing, thermoplastic, half driven off.
 float zeb=step(6.3,p.x)*step(p.x,12.6)*road*step(-22.6,p.y)*step(p.y,-14.6)*step(.5,fract((p.x-6.3)/1.4+.001));
 alb=mix(alb,vec3(.42,.43,.42),zeb*smoothstep(.25,.45,grain));
 // Slush where nobody walks, sand from the council everywhere.
 float roof=smoothstep(6.2,7.6,max(abs(p.x)-.0,abs(p.y+3.)*.62));
 float slush=roof*smoothstep(.50,.72,q(p*.55+31.)*.6+q(p*2.3)*.4)*(1.-road*.7)*smoothstep(.95,.45,height+.25*road);
 alb=mix(alb,vec3(.30,.34,.38),slush*.75);
 alb*=mix(.35,1.,smoothstep(.0,.55,height));
 // --- what falls on it ---
 float sh=smoothstep(5.6,7.6,length(p-vec2(-.3,1.3)));
 vec3 lit=vec3(.42,.58,.80)*(.26+.5*exp(-dot(p-vec2(13.,-9.),p-vec2(13.,-9.))/60.)+.45*exp(-dot(p-vec2(-14.,2.),p-vec2(-14.,2.))/70.));
 lit*=mix(.35,1.,smoothstep(3.2,6.2,R))*uCity;
 vec3 L=vec3(uStand.x-.3,1.2,uStand.y-1.4)-w;float dl=dot(L,L);
 float open=smoothstep(uStand.y-1.,uStand.y+.4,p.y);
 lit+=vec3(1.,.74,.44)*uPower*open*max(0.,dot(N,normalize(L)))*34./(6.+dl);
 lit+=vec3(1.,.66,.36)*uPower*sh*.9*exp(-R*R/95.)*max(0.,dot(N,normalize(vec3(0.,9.,-3.)-w)));
 // Headlights rake over every single stone.
 vec2 d2=p-uCar.xz;float al=dot(d2,uDir.xz),ac=abs(d2.x*uDir.z-d2.y*uDir.x);
 float beam=uCarOn*smoothstep(-.2,2.5,al)*g1(ac,1.1+al*.30)/(1.+al*al*.004);
 vec3 lc=normalize(vec3(uCar.x,-1.4,uCar.z)-w);
 lit+=vec3(1.,.93,.80)*beam*(.8+9.*max(0.,dot(N,lc)))*mix(.3,1.,smoothstep(2.,5.5,R));
 lit+=vec3(1.,.36,.02)*uBlink*3.*exp(-dot(d2,d2)/14.);
 vec3 c=alb*lit;
 // --- what lies in it ---
 vec3 I=reflect(-V,N);float F=.13+.8*pow(clamp(1.-dot(N,V),0.,1.),3.);
 float wet=mix(.8,1.9,under)*(1.-slush*.7)*(1.-zeb*.5);
 vec3 m=mix(vec3(.045,.058,.078),vec3(.07,.115,.19),smoothstep(-.1,.9,I.x+.35*I.y))*uCity;
 if(I.z<-.02){
  float t=(uStand.y-.8-w.z)/I.z;
  if(t>0.){
   float x=(w.x+I.x*t-uStand.x)/uStand.z+.3,y=(I.y*t)/uStand.z-2.7,b=.14+t*.075,in_=smoothstep(4.9+b,4.7-b,abs(x));
   vec3 k=vec3(1.,.62,.26)*4.4*uPower*smoothstep(-.9-b,-.5+b,y)*smoothstep(1.4+b,.9-b,y);
   k+=mix(vec3(.9,.10,.06),vec3(1.,.93,.8),step(.5,fract(x/.86+.25)))*uPower*1.1*smoothstep(1.3-b,1.5+b,y)*smoothstep(2.05+b,1.95-b,y);
   k+=vec3(1.,.76,.44)*uPower*4.4*smoothstep(1.9-b,2.2+b,y)*smoothstep(3.3+b,3.-b,y);
   k+=vec3(1.,.30,.05)*uRods*5.*g1(y-1.35,.12+b)*smoothstep(3.6+b,3.2,abs(x));
   m+=k*in_;
  }
  float t2=(uGoAt.z-w.z)/I.z;
  if(t2>0.){float x=w.x+I.x*t2-uGoAt.x,y=w.y+I.y*t2;m+=uGo*7.*g1(x,.22+t2*.045)*g1(y-uGoAt.y,1.6+t2*.12);}
  // Bedroom windows across the square. Somebody cannot sleep either.
  float t3=(-46.-w.z)/I.z;vec2 f=vec2(w.x+I.x*t3,w.y+I.y*t3),ci=floor(f/vec2(3.4,4.6)),cf=fract(f/vec2(3.4,4.6));
  vec2 cb=1.-smoothstep(vec2(.10,.12),vec2(.42,.50),abs(cf-.5));float on=step(.84,h(ci+3.))*cb.x*cb.y*smoothstep(1.,5.,f.y)*step(f.y,34.);
  m+=mix(vec3(1.,.66,.30),vec3(.55,.75,1.),step(.7,h(ci+9.)))*on*1.3*uCity;
  // Street lamps hang on wires over the middle of the street.
  float t4=(-18.-w.z)/I.z;if(t4>0.){float y=w.y+I.y*t4,b=.35+t4*.03;vec2 z=vec2(w.x+I.x*t4,0.);
   m+=vec3(.62,.80,1.)*4.5*uCity*(g1(z.x+13.,b)+g1(z.x-14.,b))*(g1(y-11.,1.6+t4*.1)+.6*g1(y-4.5,1.2+t4*.06));}
 }
 vec3 cr=uCar+vec3(0.,.25,0.)-w;vec3 cn=normalize(cr);float az=dot(normalize(I.xz),normalize(cn.xz)),el=I.y-cn.y;
 m+=vec3(1.,.94,.82)*uCarOn*7.*pow(max(0.,az),260.)*exp(-el*el*9.)*step(0.,dot(-cr.xz,uDir.xz));
 c+=m*F*wet*(1.-.4*smoothstep(6.4,4.6,R));
 c=mix(c,night,smoothstep(17.,44.,R));
 gl_FragColor=vec4(c,1.);}`
        }),
        mesh = new Mesh(new PlaneGeometry(110, 80).rotateX(-Math.PI / 2), material);
    mesh.position.set(0, GROUND, -16);
    return { mesh, u };
}
