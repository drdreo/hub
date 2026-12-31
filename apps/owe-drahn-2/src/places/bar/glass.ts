/** Bottles, a coupe, a tumbler, ice, and what else stands about. */
import {
    BoxGeometry,
    BufferAttribute,
    DoubleSide,
    MeshStandardMaterial,
    ShaderMaterial,
    SphereGeometry,
    type BufferGeometry
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { cyl, lathe, merge, paint, put, rng } from "../kit.ts";
import { WALL } from "./keeper.ts";

/** Clear at the front, solid at the edge, as thin glass is. Highlights stay whole, however clear it is. */
export const clear = () => {
    const m = new MeshStandardMaterial({
        roughness: 0.06,
        metalness: 0,
        transparent: true,
        vertexColors: true,
        envMapIntensity: 2.6,
        side: DoubleSide,
        depthWrite: false
    });
    m.onBeforeCompile = s => {
        s.vertexShader = `attribute float wet;varying float vWet;\n${s.vertexShader}`.replace(
            "#include <begin_vertex>",
            "#include <begin_vertex>\nvWet=wet;"
        );
        s.fragmentShader = `varying float vWet;\n${s.fragmentShader}`.replace(
            "#include <opaque_fragment>",
            `#include <opaque_fragment>
float edge=1.-min(1.,abs(dot(vViewPosition/max(1e-4,length(vViewPosition)),normal)));
vec3 shine=reflectedLight.directSpecular+reflectedLight.indirectSpecular;
float body=vWet>0.?min(vWet,1.):.03+edge*edge*edge*.7,bright=dot(shine,vec3(.333));
gl_FragColor.a=clamp(body+bright,0.,1.);
gl_FragColor.rgb=max((shine+(reflectedLight.indirectDiffuse+reflectedLight.directDiffuse)*body)/max(.001,gl_FragColor.a),0.);`
        );
    };
    return m;
};
/** `k`: how much one sees of the drink itself. 0: it is glass. */
const wet = (g: BufferGeometry, k: (r: number) => number, color = "#e9f1ea") => {
    const p = g.getAttribute("position"),
        a = new Float32Array(p.count);
    for (let i = 0; i < a.length; i++) a[i] = k(Math.hypot(p.getX(i), p.getZ(i)));
    g.setAttribute("wet", new BufferAttribute(a, 1));
    return paint(g, color);
};

/** Everything that is lit through from behind: liquor. */
export const bottleMaterial = () =>
    new ShaderMaterial({
        vertexColors: true,
        uniforms: { level: { value: 1 }, red: { value: 0 }, room: { value: 1 } },
        vertexShader: `attribute float thick;varying vec3 c,n,e;varying float k,y;
void main(){c=color;k=thick;y=position.y;vec4 w=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;e=-w.xyz;gl_Position=projectionMatrix*w;}`,
        fragmentShader: `varying vec3 c,n,e;varying float k,y;uniform float level,red,room;
void main(){vec3 N=n/max(1e-4,length(n)),V=e/max(1e-4,length(e));float f=clamp(dot(N,V),0.,1.);
vec3 o;
if(k>.5){// Light goes through the middle and gets lost in the walls. Above the liquor there is only glass.
float full=(1.-smoothstep(-.015,.015,y-(k-10.))),core=k>50.?.62+.38*f:smoothstep(.25,.95,f);
vec3 q=mix(vec3(.34,.30,.2)+c*.25,c,full);
o=q*mix(.10,1.,core*core)*level*vec3(1.75,1.35,.85);o*=1.-.55*(1.-smoothstep(0.,.05,abs(y-(k-10.))));
o+=(q+.03)*vec3(1.7,.10,.03)*red*core;
// The lamp on the post, all the way down the side.
float s=dot(N.xz,normalize(vec2(-.62,.78)));o+=vec3(.95,.8,.56)*(smoothstep(.972,.992,s)*.34+smoothstep(.93,.96,dot(N.xz,normalize(vec2(.8,.6))))*.05)*level;}
else{o=c*(.05+.34*max(0.,dot(N,normalize(vec3(-.5,.6,.6)))))*room+c*vec3(.30,.17,.07)*level*.4;}
gl_FragColor=vec4(max(o,0.),1.);}`
    });
const thick = (g: BufferGeometry, k: number) => {
    g.setAttribute(
        "thick",
        new BufferAttribute(new Float32Array(g.getAttribute("position").count).fill(k), 1)
    );
    return g;
};

const SHAPES: [number, number][][] = [
    // Round shoulders, long neck.
    [
        [0, 0],
        [0.2, 0],
        [0.21, 0.04],
        [0.21, 0.72],
        [0.17, 0.9],
        [0.07, 1.04],
        [0.065, 1.38],
        [0.085, 1.39],
        [0.085, 1.46]
    ],
    // Square shoulders: gin.
    [
        [0, 0],
        [0.22, 0],
        [0.235, 0.03],
        [0.235, 0.82],
        [0.2, 0.9],
        [0.08, 0.96],
        [0.075, 1.18],
        [0.1, 1.19],
        [0.1, 1.27]
    ],
    // Narrow and tall: something Italian.
    [
        [0, 0],
        [0.16, 0],
        [0.17, 0.04],
        [0.15, 0.9],
        [0.06, 1.25],
        [0.055, 1.6],
        [0.07, 1.61],
        [0.07, 1.68]
    ],
    // A flat decanter with a ball on top.
    [
        [0, 0],
        [0.27, 0],
        [0.31, 0.12],
        [0.29, 0.34],
        [0.12, 0.66],
        [0.07, 0.8],
        [0.1, 0.92],
        [0.04, 0.96],
        [0.1, 1.05],
        [0.1, 1.14],
        [0.0, 1.2]
    ]
];
const LIQUOR = ["#a8590e", "#143d1c", "#b8a878", "#7a0d08", "#4a1a05", "#4c5c1a", "#b87a22", "#2a0d08"];
/** Bottles on the ledge of one pane, left and right, so the middle stays free for him. */
export function bottles() {
    const all: BufferGeometry[] = [],
        r = rng(31);
    for (let bay = -3; bay <= 3; bay++)
        for (const side of [-1, 1]) {
            const n = (bay ? 2 : 1) + Math.floor(r() * 1.6);
            for (let i = 0; i < n; i++) {
                const kind = Math.floor(r() * 4),
                    shape = SHAPES[kind]!,
                    s = 0.94 + r() * 0.24,
                    x = bay * WALL.bay + side * (1.5 - i * 0.42 + r() * 0.05),
                    z = WALL.z + 0.28 + r() * 0.2,
                    facets = kind === 1 ? 8 : 16,
                    neck = shape.length - 3,
                    glass = lathe(shape.slice(0, kind === 3 ? undefined : neck + 1), facets);
                all.push(
                    thick(
                        put(
                            glass,
                            x,
                            WALL.low,
                            z,
                            0,
                            r() * 3,
                            0,
                            LIQUOR[Math.floor(r() * 8)]!,
                            s,
                            s,
                            s
                        ),
                        10 + WALL.low + s * (0.35 + r() * 0.55)
                    )
                );
                if (kind === 3) continue;
                const cap = lathe([...shape.slice(neck), [0, shape[shape.length - 1]![1]]], 10);
                all.push(
                    thick(
                        put(cap, x, WALL.low, z, 0, 0, 0, r() < 0.5 ? "#1a1210" : "#b8862f", s, s, s),
                        0
                    )
                );
                const w = shape[2]![0] + 0.004,
                    label = cyl(w, w, 0.34, 16, true);
                all.push(
                    thick(
                        put(
                            label,
                            x,
                            WALL.low + 0.42 * s,
                            z,
                            0,
                            0,
                            0,
                            r() < 0.7 ? "#c9b98f" : "#20130c",
                            s,
                            s,
                            s
                        ),
                        0
                    )
                );
            }
        }
    return merge(all);
}

/** A coupe: a saucer on a stem. Its middle is at the origin. */
const saucer = () =>
    lathe(
        [
            [0, 0.02],
            [0.3, 0.012],
            [0.33, 0.02],
            [0.3, 0.035],
            [0.06, 0.07],
            [0.03, 0.14],
            [0.026, 0.62],
            [0.05, 0.68],
            [0.24, 0.74],
            [0.42, 0.88],
            [0.485, 1.06],
            [0.495, 1.06],
            [0.49, 1.05]
        ],
        40
    );
/** With a martini in it: next to nothing to see but its bright edge. */
export const coupe = () =>
    merge([
        wet(saucer(), () => 0),
        wet(
            lathe(
                [
                    [0, 0.99],
                    [0.3, 0.99],
                    [0.415, 0.992],
                    [0.43, 1],
                    [0.452, 1.004]
                ],
                40
            ),
            r => (r > 0.42 ? 0.85 : 0.13),
            "#f0e2b4"
        )
    ]);
export const olive = () => [
    put(new SphereGeometry(0.1, 16, 12), 0.06, 0.99, 0.05, 0, 0, 0.5, "#7d9a1e", 1.25, 1, 1),
    put(new SphereGeometry(0.038, 10, 8), 0.17, 1.04, 0.05, 0, 0, 0, "#c02418"),
    // A silver pick, leaning on the rim.
    put(cyl(0.012, 0.012, 0.98, 6), 0.21, 1.075, 0.05, 0, 0, -1.2, "#d9d4c6")
];
/** Cut in eight, like everything here. */
export function tumbler() {
    const g = lathe(
        [
            [0, 0.02],
            [0.33, 0],
            [0.36, 0.04],
            [0.4, 0.72],
            [0.38, 0.72],
            [0.34, 0.12],
            [0, 0.1]
        ],
        8
    ).toNonIndexed();
    g.computeVertexNormals();
    return wet(g, () => 0);
}
export const whisky = () => paint(cyl(0.355, 0.325, 0.3, 8), "#8a3a04").translate(0, 0.28, 0);
export const ice = () => new RoundedBoxGeometry(0.3, 0.27, 0.29, 2, 0.05);

/** A linen napkin, folded twice and pressed. The glass stands on it. */
export function napkin() {
    const g: BufferGeometry[] = [];
    // Four layers, none exactly on the next.
    for (let i = 0; i < 4; i++)
        g.push(
            put(
                new BoxGeometry(0.98, 0.012, 0.98),
                (i % 2) * 0.012,
                0.008 + i * 0.013,
                i * -0.007,
                0,
                0.02 * (i % 3) - 0.02,
                0,
                i === 3 ? "#cfc8b8" : i % 2 ? "#8d8779" : "#b5ae9f"
            )
        );
    // A line of thread along the hem.
    for (const s of [-1, 1]) {
        g.push(
            put(new BoxGeometry(0.84, 0.003, 0.016), 0.012, 0.0545, s * 0.41 - 0.02, 0, 0, 0, "#2f5a41")
        );
        g.push(
            put(
                new BoxGeometry(0.016, 0.003, 0.84),
                0.012 + s * 0.41,
                0.0545,
                -0.02,
                0,
                0,
                0,
                "#2f5a41"
            )
        );
    }
    return merge(g);
}

/** What the barkeeper sends along the counter. Lit from behind, like the bottles. */
export const cocktail = () =>
    thick(
        paint(
            lathe(
                [
                    [0, 0.01],
                    [0.25, 0.01],
                    [0.25, 0.03],
                    [0.03, 0.05],
                    [0.024, 0.48],
                    [0.36, 0.94],
                    [0.375, 0.94],
                    [0.37, 0.95]
                ],
                28
            ),
            "#fff3d8"
        ),
        10
    );
/** A cone with its tip at the origin: made smaller, it is the same glass with less in it. */
export const sip = () => {
    const g = lathe(
        [
            [0, 0],
            [0.325, 0.4],
            [0.31, 0.405],
            [0, 0.405]
        ],
        28
    );
    return thick(paint(g, "#ff2f1c"), 99);
};
