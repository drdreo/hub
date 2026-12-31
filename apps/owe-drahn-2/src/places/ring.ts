/** The count lies on every table in the same place: a ring that climbs clockwise from bottom left, like a volume knob. */
import {
    AdditiveBlending,
    Color,
    CustomBlending,
    DstColorFactor,
    Mesh,
    OneFactor,
    PlaneGeometry,
    ShaderMaterial
} from "three";
import { clamp } from "./kit.ts";

/** Seats shrink so that thirty fit round one table. */
export const seatSize = (n: number) => (n > 8 ? Math.min(0.7, 19 / n) : n > 6 ? 0.78 : n > 4 ? 0.9 : 1);

export const RING = {
    from: (128 / 180) * Math.PI,
    step: (284 / 180 / 15) * Math.PI,
    out: 4.84,
    /** Slots get deeper as it gets worse. */ inner: (n: number) => 4.02 - 0.5 * clamp(n / 15),
    /** Angle of slot n. x = cos, z = sin: 90° points at whoever holds the phone. */
    at: (n: number) => (128 / 180) * Math.PI + n * ((284 / 180 / 15) * Math.PI)
};

/** Path of slot n on a canvas that shows the table from above: centre at C, U pixels per unit. */
export function slot(g: CanvasRenderingContext2D, n: number, C: number, U: number, gap = 0) {
    const a = RING.at(n - 0.5) + gap / 4,
        b = RING.at(n + 0.5) - gap / 4;
    g.beginPath();
    g.arc(C, C, (RING.inner(n) + gap) * U, a, b);
    g.arc(C, C, (RING.out - gap) * U, b, a, true);
    g.closePath();
}

/** The numbers `from`..`to`, all upright for whoever looks at the table. They grow with the danger. */
export function numerals(
    g: CanvasRenderingContext2D,
    C: number,
    U: number,
    /** A css font without a size, e.g. "900 1px 'Grenze Gotisch', serif" with 1px standing for one unit. */
    font: (px: number) => string,
    from = 0,
    to = 15,
    /** 1 = as big as the slots allow for a wide typeface. */ size = 1
) {
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (let n = from; n <= to; n++) {
        const R = (RING.inner(n) + RING.out) / 2,
            px = 1.12 * (0.74 + 0.46 * clamp(n / 15)) * size;
        g.font = font(px * U);
        g.fillText(
            String(n),
            C + Math.cos(RING.at(n)) * R * U,
            C + Math.sin(RING.at(n)) * R * U + px * 0.04 * U
        );
    }
}

export interface Ember {
    mesh: Mesh<PlaneGeometry, ShaderMaterial>;
    /** 0..15, may be in between. */ count(n: number): void;
    /** `power` 0..1 dims it, `t` makes it breathe. */ live(power: number, t: number): void;
}
/**
 * Light in the slots up to the count, one quad and one draw call.
 * `multiply` brightens what is painted below it, so dark numbers stay dark: for wood and other bright tops.
 * `add` lays light on top: for black, steel or glass, where there is nothing to multiply.
 */
export function ember(o: {
    low: string;
    high: string;
    blend?: "multiply" | "add";
    /** 1 = as on the wooden table. */ strength?: number;
}): Ember {
    const add = o.blend === "add",
        material = new ShaderMaterial({
            transparent: true,
            depthWrite: false,
            ...(add
                ? { blending: AdditiveBlending }
                : { blending: CustomBlending, blendSrc: DstColorFactor, blendDst: OneFactor }),
            uniforms: {
                n: { value: 0 },
                t: { value: 0 },
                power: { value: 1 },
                k: { value: (o.strength ?? 1) * (add ? 0.12 : 1) },
                from: { value: RING.from },
                step_: { value: RING.step },
                low: { value: new Color(o.low) },
                high: { value: new Color(o.high) }
            },
            vertexShader: `varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
            fragmentShader: `varying vec2 p;uniform float n,t,power,k,from,step_;uniform vec3 low,high;
float h(vec2 v){return fract(sin(dot(v,vec2(41.3,289.1)))*43758.5);}
float q(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){float r=length(p),a=mod(atan(-p.y,p.x)-from+step_*.5,6.2831853);
float s=a/step_,i=floor(s);if(i>15.5||i<.5)discard;
float inner=4.02-.5*i/15.,e=min(min(r-inner,4.84-r),min(fract(s),1.-fract(s))*step_*r);
float on=clamp(n-i+1.,0.,1.);if(e<0.||on<=0.)discard;
float soft=smoothstep(.02,.12,e),edge=1.-smoothstep(.03,.34,e);
float now=1.-clamp(abs(n-i),0.,1.),bad=i>9.5?1.:0.;
float live=.86+.14*q(p*2.2+t*.35);
gl_FragColor=vec4(mix(low,high,bad)*soft*on*power*live*k*(2.6+edge*2.4+now*2.6+bad*3.4),1.);}`
        }),
        mesh = new Mesh(new PlaneGeometry(10, 10), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.008;
    mesh.renderOrder = 1;
    return {
        mesh,
        count: n => void (material.uniforms["n"]!.value = n),
        live: (power, t) => {
            material.uniforms["power"]!.value = power;
            material.uniforms["t"]!.value = t;
        }
    };
}
