/** The table is a turntable: a record that holds still like the dots under a strobe lamp, a tone arm, and a fader. */
import {
    BoxGeometry,
    CatmullRomCurve3,
    CircleGeometry,
    Color,
    CylinderGeometry,
    ExtrudeGeometry,
    Group,
    LatheGeometry,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    RingGeometry,
    Shape,
    ShapeGeometry,
    TubeGeometry,
    Vector2,
    Vector3,
    type BufferGeometry,
    type Texture
} from "three";
import { clamp, cyl, lathe, merge, mix, planar, put } from "../kit.ts";
import type { Site } from "../place.ts";
import { RING } from "../ring.ts";
import { again, DECK, deck, LABEL, record, ROUGH, type Shader } from "./paint.ts";

const RIM = 5.36,
    /** Rows of strobe dots, as cast into the real thing: only one of them can hold still at a time. */
    DOTS = [168, 160, 152];

/** Shared by record and rim, so both show the same count. */
export const lit = {
    count: { value: 0 },
    power: { value: 1 },
    time: { value: 0 },
    /** Turns of the rim, in radians. */ spin: { value: 0 },
    /** How far a hand has pulled the label back, in radians. */ twist: { value: 0 },
    /** 1 = the strobe dots flash. */ flash: { value: 0 },
    /** The strobe lamp never goes out. */ strobe: { value: 1 },
    left: { value: new Vector3() },
    right: { value: new Vector3() },
    leftColour: { value: new Color() },
    rightColour: { value: new Color() }
};
const HEAD = `varying vec3 vP;uniform float count,power,time,spin,strobe,twist,flash;uniform vec3 left,right,leftColour,rightColour;
const float FROM=${RING.from.toFixed(6)},STEP=${RING.step.toFixed(6)};
const vec3 AMBER=vec3(1.,.37,.02),RED=vec3(1.,.115,.014);`;
const patch = (s: Shader, body: (f: string) => string) => {
    Object.assign(s.uniforms, lit);
    s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vP;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvP=position;");
    s.fragmentShader = body(
        s.fragmentShader.replace("#include <common>", `#include <common>\n${HEAD}`)
    );
};

function top(map: Texture) {
    const m = new MeshStandardMaterial({ map, roughness: 1, metalness: 0 });
    m.onBeforeCompile = s =>
        patch(s, f =>
            ROUGH(f)
                .replace(
                    "*texture2D(map,vMapUv).a;",
                    "*texture2D(map,vMapUv).a;roughnessFactor=mix(roughnessFactor,1.,slot);"
                )
                .replace(
                    "#include <map_fragment>",
                    `vec2 at=vMapUv-.5;
if(length(vP.xz)<${(LABEL + 0.03).toFixed(3)}){float c=cos(twist),s=sin(twist);at=mat2(c,-s,s,c)*at;}
vec4 sampledDiffuseColor=texture2D(map,at+.5);diffuseColor*=sampledDiffuseColor;
float R=length(vP.xz),S=mod(atan(vP.z,vP.x)-FROM+STEP*.5,6.2831853)/STEP,I=floor(S);
float ink=smoothstep(.07,.3,diffuseColor.r);
float inner=4.055-.5*I/15.,away=min(min(R-inner,4.805-R),(min(fract(S),1.-fract(S)))*STEP*R-.035);
float slot=I<15.5?smoothstep(0.,.03,away):0.;
float on=slot*clamp(count-I+1.,0.,1.);
diffuseColor.rgb*=1.-on*.975;
vec3 gel=vec3(0.);`
                )
                .replace(
                    "#include <emissivemap_fragment>",
                    `#include <emissivemap_fragment>
{float now=1.-clamp(abs(count-I),0.,1.),bad=step(9.5,I);
// Grooves in front of the light, and a hot edge where the gel is thin.
float groove=.86+.14*sin(R*150.),edge=1.-smoothstep(0.,.2,away);
gel=mix(AMBER,RED,bad)*mix(.8,1.2,now)*(1.+edge*.45*(1.-bad))*groove*mix(1.,1.45,bad);
// Light runs along grooves, so a lamp makes two wings that stay where they are while the record turns.
if(R>${LABEL.toFixed(2)}){
float a=atan(vP.z,vP.x),warp=sin(a-time*3.49)*.012+sin(a*3.-time*3.49)*.004;
float fine=fract(sin(floor(R*46.)*12.9898)*43758.5)-.5;
vec3 T=vec3(-vP.z,0.,vP.x)/R,V=normalize(vec3(cameraPosition)-vP);
vec3 sum=vec3(0.);
for(int i=0;i<2;i++){vec3 L=normalize((i==0?left:right)-vP),H=normalize(L+V);
float d=dot(T,H)+warp+fine*.03;
sum+=(i==0?leftColour:rightColour)*(pow(max(0.,1.-d*d),260.)*.75+pow(max(0.,1.-d*d),30.)*.12)*max(0.,L.y);}
totalEmissiveRadiance+=sum*(.55+fine*.5)*(1.-ink)*(1.-on)*mix(.24,.07,slot);}}`
                )
                .replace(
                    "#include <lights_fragment_end>",
                    `#include <lights_fragment_end>
// Numbers belong to nobody's gel. Only the white lamp has blue in it, so its share of the light can be told from that.
{float white=reflectedLight.directDiffuse.b/max(diffuseColor.b,.0005);
reflectedLight.directDiffuse=mix(reflectedLight.directDiffuse,diffuseColor.rgb*white*vec3(1.9,1.5,1.),slot);
reflectedLight.directSpecular*=1.-slot*.85;}`
                )
                .replace(
                    "#include <opaque_fragment>",
                    // Lit from below: the print is black, whatever shines from above.
                    `outgoingLight=mix(outgoingLight,gel*(1.-ink)*power+vec3(.001,.0006,.0005),on);
#include <opaque_fragment>`
                )
        );
    const mesh = new Mesh(planar(new CircleGeometry(4.97, 96).rotateX(-Math.PI / 2), 5), m);
    mesh.receiveShadow = true;
    return mesh;
}
function rim() {
    const m = new MeshStandardMaterial({ color: "#2a2a2b", roughness: 0.34, metalness: 0.75 });
    m.onBeforeCompile = s =>
        patch(s, f =>
            f
                .replace(
                    "#include <color_fragment>",
                    `#include <color_fragment>
float A=atan(vP.z,vP.x),V=(length(vP.xz)-5.03)/.29*3.,row=floor(V),dots=row<.5?${DOTS[0]}.:row<1.5?${DOTS[1]}.:${DOTS[2]}.;
float drift=spin*(row<.5?1.:row<1.5?1.9:2.9),cell=fract((A-drift)/6.2831853*dots)-.5;
vec2 q=vec2(cell*6.2831853*5.2/dots,(fract(V)-.5)*.145);
float dotR=length(q),wide=fwidth(dotR)+.004,dot_=row>=0.&&row<3.?1.-smoothstep(.052-wide,.052+wide,dotR):0.;
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.77,.73),dot_);`
                )
                .replace(
                    "#include <emissivemap_fragment>",
                    `#include <emissivemap_fragment>
{float s=mod(A-FROM+STEP*.5,6.2831853)/STEP,on=s<16.?clamp(count-s+1.,0.,1.):0.;
totalEmissiveRadiance+=mix(AMBER,RED,step(10.,s))*on*dot_*1.1*power+vec3(1.5,1.45,1.3)*dot_*flash;
// The strobe lamp paints the dots next to it, and only those.
float far=length(vP.xz-vec2(${DECK.lamp.x},${DECK.lamp.z}));
totalEmissiveRadiance+=vec3(1.,.05,.015)*(dot_*1.5+.05)*exp(-far*far*.32)*strobe;}`
                )
        );
    const mesh = new Mesh(
        new LatheGeometry(
            [
                [4.97, 0],
                [5.02, -0.015],
                [5.32, -0.36],
                [RIM, -0.42],
                [RIM, -0.66],
                [5.2, -0.72]
            ]
                .reverse()
                .map(([x, y]) => new Vector2(x, y)),
            128
        ),
        m
    );
    mesh.receiveShadow = true;
    return mesh;
}
function body(px: number) {
    const h = DECK.half,
        R = 0.95,
        s = new Shape()
            .moveTo(-h + R, -h)
            .lineTo(h - R, -h)
            .absarc(h - R, -h + R, R, -Math.PI / 2, 0)
            .lineTo(h, h - R)
            .absarc(h - R, h - R, R, 0, Math.PI / 2)
            .lineTo(-h + R, h)
            .absarc(-h + R, h - R, R, Math.PI / 2, Math.PI)
            .lineTo(-h, -h + R)
            .absarc(-h + R, -h + R, R, Math.PI, Math.PI * 1.5),
        m = new MeshStandardMaterial({
            map: again(deck(px), async () => deck(px)),
            roughness: 1,
            metalness: 0.45
        });
    m.onBeforeCompile = s =>
        patch(s, f =>
            ROUGH(f).replace(
                "#include <emissivemap_fragment>",
                `#include <emissivemap_fragment>
{float far=length(vP.xz-vec2(${DECK.lamp.x + 0.35},${DECK.lamp.z - 0.3}));
totalEmissiveRadiance+=vec3(1.,.05,.02)*diffuseColor.r*exp(-far*far*1.7)*.8*strobe;}`
            )
        );
    const plate = new Mesh(
            planar(new ShapeGeometry(s, 10).rotateX(-Math.PI / 2).translate(0, DECK.top, 0), h),
            m
        ),
        side = new ExtrudeGeometry(s, {
            depth: 0.62,
            bevelSize: 0.07,
            bevelThickness: 0.07,
            bevelSegments: 2,
            curveSegments: 10
        })
            .rotateX(-Math.PI / 2)
            .translate(0, DECK.top - 0.7, 0);
    plate.receiveShadow = true;
    return [plate, side] as const;
}

/** The arm lies along +X: pivot at 0, needle at LONG. */
const LONG = 6.16,
    /** Pivot above the table. */ HIGH = 0.92,
    /** Half way through the record, the needle is right on the line between two numbers. */ TRACK = 4.53;
function arm(metal: MeshStandardMaterial) {
    const tube = new CatmullRomCurve3(
            [
                [-0.5, 0, 0],
                [0.6, 0, 0],
                [1.5, 0, 0.02],
                [2.5, -0.03, 0.26],
                [3.7, -0.12, 0.42],
                [4.7, -0.24, 0.24],
                [5.45, -0.38, 0.02]
            ].map(([x, y, z]) => new Vector3(x, y, z))
        ),
        parts: BufferGeometry[] = [
            put(new TubeGeometry(tube, 44, 0.1, 10), 0, 0, 0, 0, 0, 0, "#d9d7d0"),
            // Counterweight with its ring of numbers.
            put(cyl(0.34, 0.34, 0.5, 28), -0.72, 0, 0, 0, 0, Math.PI / 2, "#b5b3ad"),
            put(cyl(0.36, 0.36, 0.1, 28), -0.42, 0, 0, 0, 0, Math.PI / 2, "#171616"),
            put(cyl(0.09, 0.09, 0.5, 12), -1.1, 0, 0, 0, 0, Math.PI / 2, "#8e8c86"),
            // Collar, head shell, finger lift.
            put(cyl(0.13, 0.13, 0.26, 16), 5.42, -0.37, 0.02, 0, 0, Math.PI / 2 - 0.18, "#e9e7df"),
            put(new BoxGeometry(0.54, 0.07, 0.29), 5.93, -0.47, 0, 0, 0, -0.17, "#1b1a19"),
            put(new BoxGeometry(0.24, 0.035, 0.06), 5.98, -0.45, -0.24, 0.3, -0.5, 0, "#dad7cf"),
            put(cyl(0.17, 0.2, 0.34, 18), 0, -0.06, 0, 0, 0, 0, "#3a3937"),
            put(new BoxGeometry(0.2, 0.42, 0.5), 0, 0, 0, 0, 0, 0, "#8e8c86"),
            put(new BoxGeometry(0.18, 0.9, 0.09), 0, -0.3, 0.36, 0, 0, 0, "#b5b3ad"),
            put(new BoxGeometry(0.18, 0.9, 0.09), 0, -0.3, -0.36, 0, 0, 0, "#b5b3ad")
        ],
        steel = new Mesh(merge(parts), metal),
        // The cartridge is the only pop of colour: everybody knows that shape.
        pick = new Mesh(
            merge([
                put(new BoxGeometry(0.33, 0.24, 0.2), 6.02, -0.63, 0, 0, 0, -0.1, "#c22a17"),
                put(new BoxGeometry(0.14, 0.1, 0.13), LONG - 0.02, -0.77, 0, 0, 0, 0.3, "#f1e6c9"),
                put(cyl(0.025, 0.008, 0.12, 8), LONG, -0.86, 0, 0, 0, 0, "#d9d7d0")
            ]),
            new MeshStandardMaterial({ vertexColors: true, roughness: 0.45 })
        ),
        tilt = new Group(),
        turn = new Group();
    steel.castShadow = pick.castShadow = true;
    tilt.add(steel, pick);
    turn.add(tilt);
    turn.position.y = HIGH;
    const base = new Mesh(
        merge([
            put(
                lathe(
                    [
                        [0.98, DECK.top],
                        [0.98, DECK.top + 0.08],
                        [0.9, DECK.top + 0.14],
                        [0.62, DECK.top + 0.16],
                        [0.58, DECK.top + 0.4],
                        [0.34, DECK.top + 0.46],
                        [0.3, HIGH - 0.24],
                        [0.36, HIGH - 0.2],
                        [0.36, HIGH - 0.12],
                        [0, HIGH - 0.12]
                    ],
                    36
                ),
                0,
                0,
                0,
                0,
                0,
                0,
                "#9d9b95"
            )
        ]),
        metal
    );
    base.castShadow = true;
    return { turn, tilt, base };
}

/** The cap of the fader, with its white line. */
function cap() {
    const m = new Mesh(
        merge([
            put(new BoxGeometry(0.66, 0.2, 0.4), 0, 0.16, 0, 0, 0, 0, "#26241f"),
            put(new BoxGeometry(0.54, 0.06, 0.28), 0, 0.28, 0, 0, 0, 0, "#3b3832"),
            put(new BoxGeometry(0.67, 0.21, 0.07), 0, 0.17, 0, 0, 0, 0, "#f1e6c9"),
            put(new BoxGeometry(0.55, 0.065, 0.075), 0, 0.285, 0, 0, 0, 0, "#f1e6c9")
        ]),
        new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })
    );
    m.castShadow = true;
    return m;
}

export function turntable(site: Site, metal: MeshStandardMaterial, black: MeshStandardMaterial) {
    const root = new Group(),
        a = arm(metal),
        knob = cap();
    let at = Math.PI / 4,
        far = 7.8,
        long = LONG;
    return {
        root,
        async build() {
            const px = site.low ? 1024 : 2048,
                paint = () => record(px, () => site.breathe()),
                r = top(again(await paint(), paint));
            await site.breathe();
            const [plate, side] = body(site.low ? 1024 : 2048);
            await site.breathe();
            root.add(r, rim(), plate, new Mesh(side, black));
            const { button: b, lamp: l } = DECK,
                y = DECK.top;
            const steel = new Mesh(
                merge([
                    // Start and stop. The most pressed button in this town.
                    put(new BoxGeometry(1.5, 0.14, 0.94), b.x, y + 0.07, b.z, 0, 0, 0, "#cfccc4"),
                    put(cyl(0.44, 0.47, 0.1, 32), l.x, y + 0.05, l.z, 0, 0, 0, "#a5a39d"),
                    put(cyl(0.33, 0.33, 0.5, 28, true), l.x, y + 0.35, l.z, 0, 0, 0, "#c4c1b9"),
                    put(cyl(0.35, 0.35, 0.05, 28), l.x, y + 0.62, l.z, 0, 0, 0, "#dedbd2"),
                    // Screws, one of them missing.
                    ...(
                        [
                            [-6.2, 6.2],
                            [6.2, 6.2],
                            [6.2, -6.2]
                        ] as const
                    ).map(([x, z]) =>
                        put(cyl(0.13, 0.15, 0.05, 12), x, y + 0.025, z, 0, 0, 0, "#77756f")
                    )
                ]),
                metal
            );
            steel.castShadow = true;
            const window_ = new Mesh(
                merge([
                    put(
                        new CylinderGeometry(0.345, 0.345, 0.3, 20, 1, true, 0, 3),
                        l.x,
                        y + 0.36,
                        l.z,
                        0,
                        // Towards the dots.
                        Math.atan2(-l.x, -l.z) - 2.3,
                        0
                    )
                ]),
                new MeshBasicMaterial({ color: new Color(1.5, 0.05, 0.02) })
            );
            root.add(steel, window_, knob, a.base, a.turn);
        },
        /** Finds a gap between the players for the arm, so that it never lies across a face. `seats`: 0 = far side. */
        settle(seats: number[]) {
            let best = -1;
            for (let p = 0.6; p < 1.08; p += 0.02) {
                // It crosses the circle of seats a little further in.
                const free = Math.min(...seats.map(s => Math.abs(s - (p - 0.2))), 0.45),
                    score = free - Math.abs(p - 0.8) * 0.12;
                if (score > best) {
                    best = score;
                    at = p;
                }
            }
            far = Math.min(8, 6 / Math.max(Math.sin(at), Math.cos(at)));
            far = Math.max(far, 7.4);
            const x = Math.sin(at) * far,
                z = -Math.cos(at) * far;
            // As long as it has to be for the needle to come down between 7 and 8, wherever the gap was.
            long = Math.hypot(x, z + TRACK);
            a.turn.scale.setScalar(long / LONG);
            a.turn.position.set(x, (HIGH * long) / LONG, z);
            a.base.position.set(a.turn.position.x, 0, a.turn.position.z);
        },
        /** `r`: distance of the needle from the middle. `up`: 0 on the record, 1 lifted. */
        needle(r: number, up: number, jump: number) {
            const cos = clamp((far * far + long * long - r * r) / (2 * far * long), -1, 1),
                in_ = Math.atan2(-a.turn.position.z, -a.turn.position.x),
                yaw = in_ + Math.acos(cos);
            a.turn.rotation.y = -yaw;
            a.tilt.rotation.z = up * 0.13 + jump;
        },
        fader(n: number) {
            const f = DECK.fader;
            knob.position.set(f.x, DECK.top, mix(f.from, f.to, clamp(n / 15)));
        }
    };
}
/** Everybody sits on a single: black, with a label. */
export function single() {
    const ring = (a: number, b: number, y: number, c: string) =>
        put(new RingGeometry(a, b, 36).rotateX(-Math.PI / 2), 0, y, 0, 0, 0, 0, c);
    return merge([
        ring(0.12, 0.34, 0, "#cfc3a3"),
        ring(0.34, 0.38, -0.002, "#050505"),
        ring(0.38, 0.52, 0, "#1c1b1b"),
        ring(0.52, 0.535, 0, "#3a3937"),
        ring(0.535, 0.74, 0, "#181717"),
        put(cyl(0.75, 0.75, 0.06, 36, true), 0, -0.03, 0, 0, 0, 0, "#0d0c0c")
    ]);
}
