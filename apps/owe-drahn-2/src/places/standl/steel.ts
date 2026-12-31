/**
 * The table top: brushed stainless steel. The count is squeezed onto it, mustard first and ketchup from ten.
 * Everything happens in one material, so sauce and steel share the light, the shadows and one draw call.
 */
import {
    DataTexture,
    LinearFilter,
    LinearMipmapLinearFilter,
    MeshStandardMaterial,
    RGBAFormat,
    SRGBColorSpace,
    Vector3,
    type Texture
} from "three";
import { clamp, fbm, noise, rng, TAU } from "../kit.ts";
import { numerals, RING, slot } from "../ring.ts";

export const FONT = "'Lilita One', 'Arial Black', Impact, sans-serif";
const font = (px: number) => `400 ${px}px ${FONT}`;

/** As big as 14 and 15 can be in whatever typeface we got. */
const fit = (g: CanvasRenderingContext2D) => {
    g.font = font(100);
    return Math.min(1.02, 1.36 / ((g.measureText("14").width / 100) * 1.32));
};
/** The same pen, but it draws round the letters instead of filling them. */
const outlined = (g: CanvasRenderingContext2D) =>
    new Proxy(g, {
        get(o, k) {
            if (k === "fillText") return o.strokeText.bind(o);
            const v: unknown = Reflect.get(o, k, o);
            return typeof v === "function" ? (v.bind(o) as unknown) : v;
        },
        set: (o, k, v) => Reflect.set(o, k, v, o)
    });
function canvas(px: number, draw: (g: CanvasRenderingContext2D) => void) {
    const c = Object.assign(document.createElement("canvas"), { width: px, height: px }),
        g = c.getContext("2d", { willReadFrequently: true })!;
    draw(g);
    return g;
}
function data(px: number, d: Uint8Array<ArrayBuffer>, srgb = false) {
    const t = new DataTexture(d, px, px, RGBAFormat);
    t.magFilter = LinearFilter;
    t.minFilter = LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = SRGBColorSpace;
    t.needsUpdate = true;
    return t;
}

/** Colour of the bare table with its printed numbers. Alpha: the scratches. */
function plate(px: number) {
    const U = px / 10,
        C = px / 2,
        r = rng(41),
        g = canvas(px, g => {
            g.fillStyle = "#5f6d78";
            g.fillRect(0, 0, px, px);
            // Ten to fifteen are enamel plates, burnt on in oxblood. You see from afar where it gets hot.
            for (let n = 10; n <= 15; n++) {
                slot(g, n, C, U, 0.035);
                g.fillStyle = "#35060a";
                g.fill();
                g.lineWidth = 0.035 * U;
                g.strokeStyle = "#2a0605";
                g.stroke();
            }
            // Etched lines round the others.
            g.strokeStyle = "rgba(38,44,48,.75)";
            g.lineWidth = 0.03 * U;
            for (let n = 0; n <= 9; n++) {
                slot(g, n, C, U, 0.035);
                // Polished paler than the rest, or black on steel would drown.
                g.fillStyle = "#a9b4ba";
                g.fill();
                g.stroke();
            }
            g.fillStyle = "#0e1012";
            numerals(g, C, U, font, 0, 9, 1.04);
            g.fillStyle = "#fbeed0";
            numerals(g, C, U, font, 10, 15, fit(g));
            // What is left of a hundred cans and one love story.
            g.strokeStyle = "rgba(40,34,26,.2)";
            for (const [x, y, a] of [
                [-1.7, 1.9, 0.4],
                [2.2, -1.5, 2.2]
            ] as const) {
                g.lineWidth = 0.05 * U;
                g.beginPath();
                g.arc(C + x * U, C + y * U, 0.42 * U, a, a + 4.6);
                g.stroke();
            }
            g.save();
            g.translate(C - 1.05 * U, C - 2.75 * U);
            g.rotate(-0.13);
            g.fillStyle = "rgba(46,50,54,.42)";
            g.font = `italic ${0.3 * U}px 'Comic Sans MS', 'Marker Felt', cursive`;
            g.fillText("i geh glei ham", 0, 0);
            g.restore();
        }),
        img = g.getImageData(0, 0, px, px).data,
        d = new Uint8Array(px * px * 4),
        // Circular scratches: every radius has its own brightness, and none of them goes all the way round.
        lines = Array.from({ length: 2048 }, () => r()),
        wide = Array.from({ length: 2048 }, () => r());
    for (let y = 0, i = 0; y < px; y++)
        for (let x = 0; x < px; x++, i += 4) {
            const dx = (x + 0.5 - C) / U,
                dy = (y + 0.5 - C) / U,
                R = Math.hypot(dx, dy),
                q = R * 0.35,
                part = noise((dx / (R + 0.01)) * 2.4 + q * 23, (dy / (R + 0.01)) * 2.4 + 31),
                s =
                    lines[(R * 170) & 2047]! * 0.5 +
                    wide[(R * 61) & 2047]! * 0.35 * part +
                    0.3 * noise(dx * 0.7 + 8, dy * 0.7 + 3),
                k = 0.86 + 0.2 * s + (fbm(dx * 0.8 + 50, dy * 0.8 + 20) - 0.5) * 0.14;
            d[i] = Math.min(255, img[i]! * k);
            d[i + 1] = Math.min(255, img[i + 1]! * k);
            d[i + 2] = Math.min(255, img[i + 2]! * (k + 0.01));
            d[i + 3] = clamp(s) * 255;
        }
    return data(px, d, true);
}

/** Sauce as squeezed from a bottle, in zigzags. RG slope, B thickness, A where the numbers stay clean. */
function sauce(px: number) {
    const U = px / 10,
        C = px / 2,
        path = (g: CanvasRenderingContext2D) => {
            const r = rng(9);
            for (let n = 1; n <= 15; n++) {
                const bad = n > 9,
                    zig = bad ? 7 : 6,
                    a0 = RING.at(n - 0.5) + 0.036,
                    a1 = RING.at(n + 0.5) - 0.036,
                    i = RING.inner(n) + (bad ? 0.1 : 0.17),
                    o = RING.out - (bad ? 0.12 : 0.17);
                g.beginPath();
                for (let k = 0; k <= zig; k++) {
                    const a = a0 + ((a1 - a0) * k) / zig + (r() - 0.5) * 0.012,
                        R = (k % 2 ? o : i) + (r() - 0.5) * 0.09,
                        x = C + Math.cos(a) * R * U,
                        y = C + Math.sin(a) * R * U;
                    if (k) g.lineTo(x, y);
                    else g.moveTo(x, y);
                }
                g.stroke();
                // Ketchup never stops where it should.
                if (bad)
                    for (let k = 0; k < n - 8; k++) {
                        const a = a0 + (a1 - a0) * r(),
                            R = RING.inner(n) - 0.06 - r() * r() * 0.42,
                            s = 0.035 + r() * 0.06;
                        g.beginPath();
                        g.arc(C + Math.cos(a) * R * U, C + Math.sin(a) * R * U, s * U * 0.5, 0, TAU);
                        g.stroke();
                    }
            }
        },
        // A round bead: stroke after stroke, thinner and higher.
        bead = canvas(px, g => {
            g.lineCap = g.lineJoin = "round";
            for (let k = 0; k < 7; k++) {
                const w = 1 - k / 7;
                g.lineWidth = 0.35 * w * U;
                const v = Math.round(Math.sqrt(1 - w * w * 0.94) * 255);
                g.strokeStyle = `rgb(${v},${v},${v})`;
                path(g);
            }
        }).getImageData(0, 0, px, px).data,
        num = canvas(px, g => {
            g.fillStyle = g.strokeStyle = "#fff";
            g.lineJoin = "round";
            // Half strength round the big ones: a dark edge between cream and ketchup.
            g.save();
            g.globalAlpha = 0.5;
            g.lineWidth = 0.13 * U;
            numerals(outlined(g), C, U, font, 10, 15, fit(g));
            g.restore();
            numerals(g, C, U, font, 0, 9, 1.04);
            numerals(g, C, U, font, 10, 15, fit(g));
        }).getImageData(0, 0, px, px).data,
        h = new Float32Array(px * px),
        d = new Uint8Array(px * px * 4);
    // Soften, or the beads look like stairs.
    for (let i = 0; i < h.length; i++) h[i] = bead[i * 4]! / 255;
    for (let pass = 0; pass < 2; pass++) {
        const s = h.slice();
        for (let y = 2; y < px - 2; y++)
            for (let x = 2, i = y * px + 2; x < px - 2; x++, i++)
                h[i] =
                    (s[i]! * 2 +
                        s[i - 1]! +
                        s[i + 1]! +
                        s[i - px]! +
                        s[i + px]! +
                        s[i - 2]! +
                        s[i + 2]! +
                        s[i - 2 * px]! +
                        s[i + 2 * px]!) /
                    10;
    }
    const k = (px / 1024) * 5.2;
    for (let y = 1; y < px - 1; y++)
        for (let x = 1, i = y * px + 1; x < px - 1; x++, i++) {
            const j = i * 4;
            d[j] = clamp(0.5 + (h[i - 1]! - h[i + 1]!) * k * 0.5) * 255;
            d[j + 1] = clamp(0.5 + (h[i - px]! - h[i + px]!) * k * 0.5) * 255;
            d[j + 2] = clamp(h[i]!) * 255;
            d[j + 3] = num[j + 3]!;
        }
    return data(px, d);
}

export interface Steel {
    /** The sauce. Only the shader knows it, so whoever clears the table has to free it. */ goo: Texture;
    material: MeshStandardMaterial;
    u: {
        n: { value: number };
        smear: { value: number };
        /** How far the sauce reached before it was wiped. */ reach: { value: number };
        power: { value: number };
        heat: { value: number };
        rods: { value: number };
        go: { value: Vector3 };
        car: { value: Vector3 };
        carOn: { value: number };
        city: { value: number };
        stand: { value: Vector3 };
        /** Middle of the cup, and how high its rim is. Its shadow is long when the taxi looks at us. */ cup: {
            value: Vector3;
        };
        die: { value: Vector3 };
    };
}
export async function steel(
    px: number,
    breathe: () => Promise<void>,
    shared: Pick<Steel["u"], "city" | "stand">
): Promise<Steel> {
    const map: Texture = plate(px);
    await breathe();
    const goo: Texture = sauce(px);
    await breathe();
    const u: Steel["u"] = {
            n: { value: 0 },
            smear: { value: 0 },
            reach: { value: 0 },
            power: { value: 1 },
            heat: { value: 0 },
            rods: { value: 1 },
            go: { value: new Vector3() },
            car: { value: new Vector3(20, -2, -20) },
            carOn: { value: 0 },
            ...shared,
            cup: { value: new Vector3(0, 0, 0) },
            die: { value: new Vector3(0, 0, 0) }
        },
        material = new MeshStandardMaterial({
            map,
            roughness: 0.42,
            metalness: 0.7,
            envMapIntensity: 0.6
        });
    material.onBeforeCompile = s => {
        Object.assign(s.uniforms, {
            goo: { value: goo },
            uN: u.n,
            uSmear: u.smear,
            uReach: u.reach,
            uPower: u.power,
            uHeat: u.heat,
            uRods: u.rods,
            uGo: u.go,
            uCar: u.car,
            uCarOn: u.carOn,
            uCity: u.city,
            uStand: u.stand,
            uCup: u.cup,
            uDie: u.die
        });
        s.vertexShader = s.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vW;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvW=position;");
        s.fragmentShader = s.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>
varying vec3 vW;uniform sampler2D goo;uniform float uN,uSmear,uReach,uPower,uHeat,uRods,uCarOn,uCity;uniform vec3 uGo,uCar,uStand,uCup,uDie;
float sOn,sBad,sEdge,sGrow,sNum,sScratch,sPlate;vec2 sSlope;
// Brushed in circles: light only shines back where the scratch lies across it.
// How much of a small lamp L still gets past an upright thing: o = middle and height, r = its radius.
float past(vec3 L,vec3 o,float r){vec2 d=L.xz-vW.xz;float n=dot(d,d),t=clamp(dot(o.xy-vW.xz,d)/max(n,1e-6),0.,1.);
float gap=length(vW.xz+d*t-o.xy);return 1.-(1.-smoothstep(r*.86,r*1.12,gap))*smoothstep(.02,.05,t)*(1.-smoothstep(o.z*.85,o.z*1.1,L.y*t));}
float hair(vec3 L,vec3 V,vec3 T,float w){float d=dot(T,normalize(L+V));return exp(-d*d/w);}`
            )
            .replace(
                "#include <map_fragment>",
                `vec4 tx=texture2D(map,vMapUv);sScratch=tx.a;vec3 base=tx.rgb;
float a=mod(atan(vW.z,vW.x)-${RING.from.toFixed(5)}+${(RING.step / 2).toFixed(5)},6.2831853),sl=a/${RING.step.toFixed(5)};
vec4 go=texture2D(goo,vMapUv);
float i_=floor(sl);sBad=step(9.5,i_)*step(i_,15.5);sNum=smoothstep(.62,.9,go.a);sEdge=smoothstep(.15,.42,go.a)*(1.-sNum);sPlate=sBad*step(4.05-.5*i_/15.,length(vW.xz))*step(length(vW.xz),4.81);
float front=uN+1.-sl,grow=smoothstep(-.02,.22,front)*step(1.,sl)*step(sl,16.);
float th=go.b*grow;sOn=smoothstep(.1,.24,th)*step(.01,uN);sGrow=grow*step(.01,uN);
sSlope=(go.rg-.5)*2.;
vec3 must=mix(vec3(.40,.15,.003),vec3(.80,.40,.010),smoothstep(.2,.95,th));
vec3 ketch=mix(vec3(.17,.003,.002),vec3(.25,.006,.004),smoothstep(.2,.95,th));
// Wiped off with a napkin, but not by anybody who cleans for a living.
float film=uSmear*go.b*(.35+.65*fract(sin(floor(length(vW.xz)*26.)*41.7)*917.3))*step(1.,sl)*step(sl,uReach+1.)*(1.-sNum);
base=mix(base,mix(vec3(.55,.29,.03),vec3(.38,.03,.015),sBad),film*.75);
// The sauce darkens the steel where it touches it.
base*=1.-.55*smoothstep(.0,.12,th)*(1.-sOn);
float keep=sNum;sOn*=1.-keep;
// Thin sauce between the beads, so the number never stands on two colours.
base=mix(base,vec3(.21,.004,.003),sPlate*sGrow*(1.-sNum));
// The far side lies right under the lamp: a bit deeper there, so that all six come out the same red.
ketch*=mix(.8,1.,smoothstep(-3.4,1.6,vW.z));
base=mix(base,mix(must,ketch,sBad),sOn);
base=mix(base,vec3(.016,.001,.001),sEdge*sBad*sGrow);sOn*=1.-sEdge*sBad;
base*=mix(1.,.45,sNum*(1.-sBad));
diffuseColor.rgb*=base;`
            )
            .replace(
                "#include <roughnessmap_fragment>",
                `float roughnessFactor=mix(roughness+(sScratch-.5)*.16,mix(.30,.16,sBad),max(sOn,sPlate*.6));`
            )
            .replace(
                "#include <metalnessmap_fragment>",
                "float metalnessFactor=metalness*(1.-max(sOn,sPlate))*(1.-sNum);"
            )
            .replace(
                "#include <normal_fragment_maps>",
                `normal=normalize((viewMatrix*vec4(normalize(vec3(sSlope.x*sOn*.95,1.,sSlope.y*sOn*.95)),0.)).xyz);`
            )
            .replace(
                "#include <lights_fragment_end>",
                `#include <lights_fragment_end>
reflectedLight.indirectSpecular*=1.-.9*sNum*(1.-sBad);
reflectedLight.indirectSpecular*=1.-.65*sPlate*(1.-sOn);reflectedLight.indirectSpecular*=1.-.95*sOn*sBad;reflectedLight.directSpecular*=1.-.6*sPlate*(1.-sOn);reflectedLight.directSpecular*=1.-.86*sOn*sBad;
{float bare=(1.-sOn)*metalnessFactor/max(metalness,.01);
vec3 Vw=normalize(cameraPosition-vW);float rr=length(vW.xz);
vec3 T=normalize(vec3(-vW.z,0.,vW.x)/(rr+.02)+vec3(0.,(sScratch-.5)*.05,0.));
// The key light has its shadow in the diffuse part already. Its shine must not lie on top of that shadow.
float lit=clamp(dot(reflectedLight.directDiffuse,vec3(.333))/max(.02,dot(material.diffuseColor,vec3(.333)))*.62,0.,1.);
float g=.25+1.3*sScratch;
float mid=smoothstep(.0,1.3,rr);
vec3 sh=vec3(0.);
// Two heating rods and the long window of the stand on the far side: warm fans.
sh+=vec3(1.,.40,.11)*uRods*.62*(hair(vec3(uStand.x-2.6*uStand.z,3.,uStand.y-.8)-vW,Vw,T,.0032)+hair(vec3(uStand.x+2.6*uStand.z,3.,uStand.y-.8)-vW,Vw,T,.0032));
sh+=vec3(1.,.93,.80)*uPower*.62*hair(vec3(uStand.x-.3,5.,uStand.y-1.8)-vW,Vw,T,.0042);
// The street behind us: cold.
sh+=vec3(.36,.58,.86)*.34*uCity*hair(vec3(11.,9.,5.)-vW,Vw,T,.0050);
sh+=uGo*.10*hair(vec3(7.5,3.,-11.)-vW,Vw,T,.0016)*smoothstep(1.5,5.,rr);
float dark_=min(past(uCar,uCup,1.22),past(uCar,uDie,.5));
vec3 beam=vec3(1.,.93,.78)*uCarOn*dark_;
reflectedLight.directSpecular+=beam*1.9*hair(uCar-vW,Vw,T,.0075)*g*bare;
reflectedLight.directDiffuse*=mix(vec3(1.),vec3(.40,.60,.88),bare*(1.-sNum));
reflectedLight.directSpecular*=mix(vec3(1.),vec3(.45,.5,.58),bare);
// The taxi may light the sauce, but not make it glow into the numbers.
reflectedLight.directDiffuse*=1.-uCarOn*sOn*mix(.3,.88,sBad);reflectedLight.directSpecular*=1.-uCarOn*sOn*mix(.45,.95,sBad);
float ink=sNum*(1.-sBad);reflectedLight.directSpecular*=1.-.9*ink;reflectedLight.indirectDiffuse*=1.-.6*ink;
reflectedLight.directSpecular+=sh*g*bare*mix(.75,1.,mid)*mix(.22,1.,lit);
// Enough of its own to be read while the light is down.
reflectedLight.directDiffuse+=diffuseColor.rgb*sOn*.10*uPower;
reflectedLight.directDiffuse+=diffuseColor.rgb*sNum*sBad*sGrow*.32*uPower;
reflectedLight.directDiffuse+=beam*diffuseColor.rgb*(1.-.9*ink)*mix(1.25,.12,max(sOn,sPlate*(1.-sNum)))*(.7+.6*sScratch);}`
            );
    };
    return { material, u, goo };
}
