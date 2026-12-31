/** The arch: bricks, a wall of speakers, three lamps on a pipe, and a window behind which the train goes by. */
import {
    AdditiveBlending,
    DoubleSide,
    BoxGeometry,
    BufferAttribute,
    BufferGeometry,
    CatmullRomCurve3,
    Color,
    CylinderGeometry,
    Group,
    InstancedMesh,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    Object3D,
    Path,
    PlaneGeometry,
    Points,
    Quaternion,
    ShaderMaterial,
    Shape,
    ShapeGeometry,
    SphereGeometry,
    TorusGeometry,
    TubeGeometry,
    Vector3
} from "three";
import { cyl, lathe, merge, mix, put, rng, Swing, TAU } from "../kit.ts";
import type { Site } from "../place.ts";
import {
    bakeBricks,
    BRICK,
    bricks,
    concrete,
    DECK,
    FLOOR,
    PRINT,
    prints,
    again,
    ROUGH,
    type Shader
} from "./paint.ts";

const GROUND = -2.7,
    WALL = -9.9,
    SIDE = 12.6,
    /** The niche: half its width, where the curve starts, how high it goes. */
    ARCH = { w: 4.75, y: -0.4, h: 3.35, deep: 1.7 };

/** Lamps that only touch the room, worked out in the room's own materials: the table never pays for them. */
const glow = {
    sour: { value: new Color("#b9c41e") },
    red: { value: new Color("#e01d0c") },
    amber: { value: new Color("#ff9a2e") },
    wash: { value: new Vector3(1, 1, 1) },
    street: { value: 1 }
};
const wash = (s: Shader, more: (f: string) => string = f => f) => {
    Object.assign(s.uniforms, glow);
    s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vW;")
        .replace(
            "#include <fog_vertex>",
            "#include <fog_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;"
        );
    s.fragmentShader = more(
        s.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>
varying vec3 vW;uniform vec3 sour,red,amber,wash;uniform float street;
vec3 can(vec3 at,vec3 c,vec3 N,vec3 V,float rough,vec3 paint){vec3 l=at-vW;float d=length(l);l/=d;
float n=max(dot(N,l),0.),h=pow(max(dot(N,normalize(l+V)),0.),mix(90.,6.,rough))*(1.-rough)*2.5;
return c*(paint*n+h*step(.001,n))/(1.+d*d*.16);}`
            )
            .replace(
                "#include <opaque_fragment>",
                // A step back from the table: the walls are never as loud as the game.
                "outgoingLight=mix(outgoingLight,vec3(dot(outgoingLight,vec3(.2126,.7152,.0722))),.2);\n#include <opaque_fragment>"
            )
            .replace(
                "#include <lights_fragment_end>",
                `#include <lights_fragment_end>
{vec3 N=inverseTransformDirection(normal,viewMatrix),V=normalize(cameraPosition-vW);float q=roughnessFactor;vec3 p=diffuseColor.rgb;
reflectedLight.directDiffuse+=can(vec3(-6.6,-2.2,-8.7),amber*wash.x*3.6,N,V,q,p)+can(vec3(6.6,-2.2,-8.7),red*wash.y*5.6,N,V,q,p)
+can(vec3(-1.9,2.7,-6.9),sour*wash.z*6.,N,V,q,p)+can(vec3(1.,5.5,-7.),amber*wash.z*2.2,N,V,q,p)+can(vec3(0.,2.6,-11.),amber*street*2.4,N,V,q,p);}`
            )
    );
};

/** One lamp hangs from here and looks there. */
interface Lamp {
    x: number;
    y: number;
    z: number;
    to: [number, number, number];
    gel: string;
    /** Strength of beam and gel. */ k: number;
}
const LAMPS: Lamp[] = [
    { x: -1.75, y: 4.1, z: -8.1, to: [-2.3, 0, 0.2], gel: "#c3d02a", k: 1 },
    { x: -5.1, y: 4.05, z: -8.1, to: [-3.4, 0, -2.6], gel: "#ffa132", k: 0.55 },
    { x: 3.2, y: 4.05, z: -8.1, to: [1.9, 0, 0.6], gel: "#f0200c", k: 1.15 }
];
const DROP = 1.25,
    BEAM = 11;

const FAN = `varying vec2 vP;uniform float time,train,street,seed;
float h(vec2 v){return fract(sin(dot(v,vec2(41.3,289.1)))*43758.5);}
float q(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){
vec2 p=vP-vec2(0.,-.55);float r=length(p*vec2(.78,1.)),a=atan(p.y,p.x);
// Iron bars: spokes and two hoops, as in every station of that railway.
float bars=min(abs(fract(a/3.14159*9.+.5)-.5)*r*.35,min(abs(r-1.55),abs(r-2.55))),bar=smoothstep(.035,.06,bars);
float pane=h(vec2(floor(a/3.14159*9.),step(1.55,r)+step(2.55,r)));
float dirt=.55+.5*q(vP*1.6)+.12*q(vP*vec2(3.,14.));
vec3 lamp=vec3(1.,.5,.12)*(.15+.55*exp(-dot(vP-vec2(1.6,1.1),vP-vec2(1.6,1.1))*.35))*street*(.6+pane*.6);
// The train: lit windows, dark gaps between them and longer ones between the cars.
float x=vP.x+train*42.-21.,car=fract(x/9.),win=smoothstep(.0,.16,fract(x/2.25)-.12)*smoothstep(.0,.16,.88-fract(x/2.25));
float there=step(0.,train)*smoothstep(-15.,-13.,x)*smoothstep(15.,13.,x)*step(.06,car);
float band=smoothstep(.55,.8,vP.y)*smoothstep(2.2,1.9,vP.y);
lamp=mix(lamp,vec3(1.,.78,.42)*(.03+win*band*2.6),there*.96);
gl_FragColor=vec4(lamp*dirt*bar+vec3(.004),1.);
#include <colorspace_fragment>
}`;

export function room(site: Site, metal: MeshStandardMaterial, black: MeshStandardMaterial) {
    const root = new Group(),
        O = new Object3D(),
        Q = new Quaternion(),
        Z = new Vector3(0, 0, 1),
        V = new Vector3(),
        swings = LAMPS.map(() => new Swing(7, 0.75)),
        fan = {
            time: { value: 0 },
            train: { value: -1 },
            street: glow.street
        },
        air = { time: { value: 0 }, power: { value: 1 } },
        leds = { level: { value: 0 }, power: { value: 1 }, alarm: { value: 0 } },
        fall = { time: { value: 99 }, power: air.power };
    let cones: Mesh,
        cups: Mesh,
        dust: Points,
        bodies: InstancedMesh,
        gels: InstancedMesh,
        beams: InstancedMesh;

    const walls = (map: ReturnType<typeof bakeBricks>) => {
        const m = new MeshStandardMaterial({ ...map, roughness: 0.92, side: DoubleSide });
        // Up to the shoulder somebody once painted it black, and people have leaned on it ever since.
        m.onBeforeCompile = s =>
            wash(s, f =>
                f.replace(
                    "#include <map_fragment>",
                    `#include <map_fragment>
{float n=dot(diffuseColor.rgb,vec3(1.2)),e=vW.y-.35-sin(vW.x*1.7)*.05-sin(vW.x*9.+vW.z*5.)*.03-(n-.3)*.35;
float k=1.-smoothstep(-.08,.06,e);k*=smoothstep(.95,.35,n+.12*sin(vW.x*3.1)*sin(vW.y*4.7));
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.022,.021,.02)+diffuseColor.rgb*.06,k);
diffuseColor.rgb*=mix(1.,.55,smoothstep(3.,8.,vW.y));}`
                )
            );
        const uv = (g: BufferGeometry, f: (x: number, y: number, z: number) => [number, number]) => {
            const p = g.getAttribute("position"),
                a = new Float32Array(p.count * 2);
            for (let i = 0; i < p.count; i++)
                a.set(
                    f(p.getX(i), p.getY(i), p.getZ(i)).map(v => v / BRICK),
                    i * 2
                );
            g.setAttribute("uv", new BufferAttribute(a, 2));
            return g;
        };
        const face = new Shape([
                new Vector3(-SIDE, GROUND),
                new Vector3(SIDE, GROUND),
                new Vector3(SIDE, 9),
                new Vector3(-SIDE, 9)
            ] as never),
            hole = new Path()
                .moveTo(-ARCH.w, GROUND)
                .lineTo(ARCH.w, GROUND)
                .lineTo(ARCH.w, ARCH.y)
                .absellipse(0, ARCH.y, ARCH.w, ARCH.h, 0, Math.PI, false)
                .lineTo(-ARCH.w, GROUND);
        face.holes.push(hole);
        const gs: BufferGeometry[] = [
            uv(new ShapeGeometry(face, 20).translate(0, 0, WALL), (x, y) => [x, y]),
            uv(new PlaneGeometry(11, 8).translate(0, 1.2, WALL - ARCH.deep), (x, y) => [x + 1, y])
        ];
        // The two courses of bricks on edge that carry a train.
        const r = rng(3);
        for (const [k, n, R] of [
            [0, 46, 0.24],
            [1, 50, 0.72]
        ] as const)
            for (let i = 0; i < n; i++) {
                const a = ((i + 0.5) / n) * Math.PI,
                    x = Math.cos(a) * (ARCH.w + R),
                    y = ARCH.y + Math.sin(a) * (ARCH.h + R),
                    // Bricks stand square to the curve.
                    t = Math.atan2(Math.sin(a) / (ARCH.h + R), Math.cos(a) / (ARCH.w + R)),
                    len = (Math.PI * (ARCH.w + ARCH.h + 2 * R)) / 2 / n,
                    b = new BoxGeometry(0.45, len * 0.86, 0.3);
                b.rotateZ(t).translate(x, y, WALL + 0.02 + k * 0.03 + r() * 0.05);
                const u0 = Math.floor(r() * 8) * 0.9 + 0.1,
                    v0 = Math.floor(r() * 6) * 0.6 + 0.04;
                uv(b, (bx, by) => [
                    u0 + ((bx - x) * Math.cos(t) + (by - y) * Math.sin(t) + 0.23) * 0.9,
                    v0 + (-(bx - x) * Math.sin(t) + (by - y) * Math.cos(t) + 0.12) * 0.9
                ]);
                gs.push(b);
            }
        // Under the curve.
        const inside = new BufferGeometry(),
            pos: number[] = [],
            uvs: number[] = [],
            ix: number[] = [],
            pts: [number, number][] = [[-ARCH.w, GROUND]];
        for (let i = 0; i <= 28; i++) {
            const a = Math.PI * (1 - i / 28);
            pts.push([Math.cos(a) * ARCH.w, ARCH.y + Math.sin(a) * ARCH.h]);
        }
        pts.push([ARCH.w, GROUND]);
        let run = 0;
        pts.forEach(([x, y], i) => {
            if (i) run += Math.hypot(x - pts[i - 1]![0], y - pts[i - 1]![1]);
            pos.push(x, y, WALL, x, y, WALL - ARCH.deep);
            uvs.push(0, run / BRICK, ARCH.deep / BRICK, run / BRICK);
            if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
        });
        inside.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
        inside.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
        inside.setIndex(ix);
        inside.computeVertexNormals();
        gs.push(inside);
        // The big vault everybody stands in, left and right.
        for (const s of [-1, 1]) {
            const vault = new BufferGeometry(),
                p: number[] = [],
                u: number[] = [],
                id: number[] = [];
            let l = 0,
                px = 0,
                py = 0;
            for (let i = 0; i <= 12; i++) {
                const a = i ? ((i - 1) / 11) * 1.1 : 0,
                    x = i ? Math.cos(a) * SIDE : SIDE,
                    y = i ? 1 + Math.sin(a) * 9 : GROUND;
                if (i) l += Math.hypot(x - px, y - py);
                px = x;
                py = y;
                p.push(s * x, y, WALL, s * x, y, 9);
                u.push(0, l / BRICK, 18.9 / BRICK, l / BRICK);
                if (i)
                    id.push(
                        ...(s > 0
                            ? [i * 2 - 2, i * 2, i * 2 - 1, i * 2, i * 2 + 1, i * 2 - 1]
                            : [i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1])
                    );
            }
            vault.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
            vault.setAttribute("uv", new BufferAttribute(new Float32Array(u), 2));
            vault.setIndex(id);
            vault.computeVertexNormals();
            gs.push(vault);
        }
        root.add(new Mesh(merge(gs), m));
    };

    const floor = () => {
        const m = new MeshStandardMaterial({ map: concrete(site.low ? 256 : 512), roughness: 1 });
        m.onBeforeCompile = s => wash(s, ROUGH);
        const g = new PlaneGeometry(26, 24).rotateX(-Math.PI / 2).translate(0, GROUND, 0),
            p = g.getAttribute("position"),
            u = g.getAttribute("uv");
        for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / FLOOR, p.getZ(i) / FLOOR);
        const mesh = new Mesh(g, m);
        mesh.receiveShadow = true;
        root.add(mesh);
    };

    const things = () => {
        const dark: BufferGeometry[] = [],
            steel: BufferGeometry[] = [],
            moving: BufferGeometry[] = [],
            glasses: BufferGeometry[] = [],
            printed: BufferGeometry[] = [],
            r = rng(8);
        const box = (
            w: number,
            h: number,
            d: number,
            x: number,
            y: number,
            z: number,
            c: string,
            ry = 0,
            rz = 0
        ) => put(new BoxGeometry(w, h, d), x, y, z, 0, ry, rz, c);
        /** A quad with one print on it. */
        const print = (
            k: keyof typeof PRINT,
            w: number,
            x: number,
            y: number,
            z: number,
            tilt = 0,
            turn = 0,
            lie = 0
        ) => {
            const [a, b, c, d] = PRINT[k],
                g = new PlaneGeometry(w, (w * d) / c),
                u = g.getAttribute("uv");
            for (let i = 0; i < 4; i++)
                u.setXY(i, (a + u.getX(i) * c) / 1024, 1 - (b + (1 - u.getY(i)) * d) / 1024);
            return put(g.rotateZ(tilt), x, y, z, lie, turn, 0);
        };
        // Speakers. Two towers beside the window, two low ones under it.
        const bin = (x: number, y: number, z: number, w: number, h: number) => {
            dark.push(
                box(w, h, 1.5, x, y, z, "#191817"),
                box(w - 0.18, h - 0.18, 0.05, x, y, z + 0.76, "#0c0b0b"),
                // Handles, worn at the edges.
                box(w + 0.02, 0.035, 0.05, x, y + h / 2 - 0.015, z + 0.75, "#5d564b"),
                box(0.035, h, 0.05, x - w / 2 + 0.015, y, z + 0.75, "#4a443b")
            );
            const R = Math.min(w, h) * 0.41;
            dark.push(
                put(new TorusGeometry(R, 0.05, 6, 32), x, y, z + 1.02, 0, 0, 0, "#6f6a60"),
                put(
                    cyl(R + 0.03, R + 0.05, 0.28, 32, true),
                    x,
                    y,
                    z + 0.88,
                    Math.PI / 2,
                    0,
                    0,
                    "#2a2826"
                )
            );
            moving.push(
                put(
                    lathe(
                        [
                            [R * 0.98, 0.0],
                            [R * 0.9, 0.09],
                            [R * 0.8, 0.0]
                        ],
                        32
                    ).rotateX(Math.PI / 2),
                    x,
                    y,
                    z + 1.02,
                    0,
                    0,
                    0,
                    "#2b2a29"
                ),
                put(
                    lathe(
                        [
                            [R * 0.8, 0],
                            [R * 0.3, -0.24]
                        ],
                        32
                    ).rotateX(Math.PI / 2),
                    x,
                    y,
                    z + 1.02,
                    0,
                    0,
                    0,
                    "#8f8678"
                ),
                put(
                    new SphereGeometry(R * 0.34, 20, 8, 0, TAU, 0, 1.2).rotateX(Math.PI / 2),
                    x,
                    y,
                    z + 1.02 - 0.3,
                    0,
                    0,
                    0,
                    "#2e2b28"
                )
            );
        };
        const z = WALL - 0.35,
            H = 1.52;
        for (const s of [-1, 1]) {
            for (let i = 0; i < 3; i++)
                bin(
                    s * 3.42 + (r() - 0.5) * 0.06,
                    GROUND + H * (i + 0.5),
                    z + i * -0.03,
                    1.95,
                    H - 0.03
                );
            for (let i = 0; i < 2; i++) bin(s * 1.16, GROUND + H * (i + 0.5), z, 2.2, H - 0.03);
        }
        // The amplifier with its row of lights.
        const top = GROUND + H * 2;
        dark.push(box(2.7, 0.56, 0.7, 0, top + 0.3, z + 0.2, "#232221"));
        steel.push(
            box(2.74, 0.05, 0.05, 0, top + 0.57, z + 0.55, "#a8a59d"),
            box(2.74, 0.05, 0.05, 0, top + 0.03, z + 0.55, "#a8a59d"),
            ...[-1.24, 1.24].map(x =>
                put(cyl(0.07, 0.07, 0.08, 10), x, top + 0.3, z + 0.58, Math.PI / 2, 0, 0, "#c9c6bd")
            )
        );
        // The exit sign hangs from the arch in a box of its own.
        dark.push(box(1.32, 0.7, 0.16, 4.9, 1, WALL + 0.42, "#2e2f2c"));
        steel.push(
            ...[4.5, 5.3].map(x =>
                put(cyl(0.018, 0.018, 1.5, 6), x, 2.05, WALL + 0.42, 0, 0, 0, "#8f8d87")
            )
        );
        // The pipe with the lamps, and the cable somebody taped to it.
        steel.push(put(cyl(0.075, 0.075, 25, 12), 0, 4.36, -8.1, 0, 0, Math.PI / 2, "#8f8d87"));
        for (const l of LAMPS) steel.push(box(0.16, 0.26, 0.22, l.x, 4.34, l.z, "#55534f"));
        const wire = (pts: number[][], R = 0.045, n = 40, c = "#0d0c0c") =>
            dark.push(
                put(
                    new TubeGeometry(
                        new CatmullRomCurve3(pts.map(([x, y, q]) => new Vector3(x, y, q))),
                        n,
                        R,
                        5
                    ),
                    0,
                    0,
                    0,
                    0,
                    0,
                    0,
                    c
                )
            );
        wire([
            [-9, 4.45, -8.05],
            [-6.4, 4.12, -8],
            [-5, 4.48, -8.1],
            [-2.4, 4.1, -8],
            [0.3, 4.48, -8.1],
            [2.8, 4.05, -8],
            [5, 4.48, -8.1],
            [6.2, 4.4, -8.2],
            [6.5, 1, -9.7],
            [6.4, GROUND + 0.05, -9.5],
            [5.2, GROUND + 0.05, -8.4],
            [1, GROUND + 0.05, -7.6]
        ]);
        wire([
            [-11, GROUND + 0.05, -3],
            [-9.2, GROUND + 0.05, -1.4],
            [-7.6, GROUND + 0.05, -2.6],
            [-6.4, GROUND + 0.05, -1.6]
        ]);
        /** A road case: black panels, aluminium edges, ball corners. */
        const crate = (
            w: number,
            h: number,
            d: number,
            x: number,
            y: number,
            q: number,
            ry: number,
            k: "case1" | "case2"
        ) => {
            const a: BufferGeometry[] = [box(w, h, d, 0, 0, 0, "#26282b")],
                b: BufferGeometry[] = [];
            for (const sx of [-1, 1])
                for (const sy of [-1, 1]) {
                    b.push(box(0.09, 0.09, d + 0.02, (sx * w) / 2, (sy * h) / 2, 0, "#a5a39c"));
                    b.push(box(w + 0.02, 0.09, 0.09, 0, (sy * h) / 2, (sx * d) / 2, "#a5a39c"));
                    b.push(box(0.09, h + 0.02, 0.09, (sx * w) / 2, 0, (sy * d) / 2, "#a5a39c"));
                    for (const sz of [-1, 1])
                        b.push(
                            put(
                                new SphereGeometry(0.12, 8, 6),
                                (sx * w) / 2,
                                (sy * h) / 2,
                                (sz * d) / 2,
                                0,
                                0,
                                0,
                                "#c4c1b9"
                            )
                        );
                }
            b.push(box(w, 0.05, 0.03, 0, h * 0.2, d / 2 + 0.01, "#8f8d87"));
            for (const sx of [-0.3, 0.3])
                b.push(box(0.26, 0.3, 0.05, sx * w, h * 0.2, d / 2 + 0.03, "#c4c1b9"));
            const move = (g: BufferGeometry) => put(g, x, y, q, 0, ry, 0);
            dark.push(...a.map(move));
            steel.push(...b.map(move));
            printed.push(
                move(print(k, Math.min(w * 0.8, 2.1), 0, -h * 0.17, d / 2 + 0.03)),
                move(print(k, Math.min(w * 0.8, 2.1), 0, h / 2 + 0.02, d * 0.12, 0, 0, -Math.PI / 2))
            );
        };
        crate(2.5, 1.5, 1.5, -7, GROUND + 0.75, -7.9, 0.12, "case1");
        crate(1.9, 1.1, 1.3, -7.2, GROUND + 2.08, -8, -0.1, "case2");
        crate(2.3, 1.7, 1.5, 7, GROUND + 0.85, -8, -0.14, "case2");
        crate(2.6, 1.6, 1.7, -10.4, GROUND + 0.8, -3.6, 1.2, "case1");
        crate(2.2, 1.2, 1.5, -10.6, GROUND + 0.6, 0.2, 1.5, "case2");
        crate(2.6, 1.6, 1.7, 10.4, GROUND + 0.8, -3, -1.15, "case1");
        // What the deck stands on.
        crate(3.6, 1, 11, -4.2, GROUND + 0.5, 0, 0, "case1");
        crate(3.6, 1, 11, 4.2, GROUND + 0.5, 0, 0, "case1");
        // Beer in plastic cups, wherever there is a flat place.
        const beer = (x: number, y: number, q: number, full = 0.75) =>
            glasses.push(
                put(cyl(0.2, 0.15, 0.5 * full, 14), x, y + 0.25 * full, q, 0, 0, 0, "#c47a12"),
                put(cyl(0.205, 0.2, 0.09, 14), x, y + 0.5 * full + 0.04, q, 0, 0, 0, "#efe4c8")
            );
        const high = GROUND + H * 3;
        beer(-3.9, high, z + 0.45);
        beer(-3.35, high, z + 0.3, 0.5);
        beer(2.9, high, z + 0.45, 0.8);
        beer(-6.7, GROUND + 2.63, -7.7);
        beer(-7.6, GROUND + 2.63, -7.85, 0.4);
        beer(6.6, GROUND + 1.7, -7.7);
        beer(7.1, GROUND + 1.7, -7.5, 0.3);
        beer(-10.2, GROUND + 1.6, -3.2);
        beer(-10.5, GROUND + 1.2, 0.4, 0.6);
        beer(10.2, GROUND + 1.6, -2.7);
        // Trodden cups and tape on the floor.
        for (let i = 0; i < 12; i++) {
            const s = i % 2 ? 1 : -1;
            dark.push(
                put(
                    cyl(0.2, 0.15, 0.34, 10),
                    s * (7.6 + r() * 4),
                    GROUND + 0.12,
                    -7 + r() * 11,
                    1.4 + r() * 0.3,
                    r() * TAU,
                    0,
                    "#8d867a",
                    1,
                    1,
                    0.6
                )
            );
        }
        for (const [x, q, a, l] of [
            [-8.6, -5, 0.4, 1.6],
            [-8.6, -5, 2, 1.6],
            [8.8, -5.6, 0.2, 2.2],
            [-9.1, 3, 1.4, 2.6]
        ] as const)
            dark.push(box(l, 0.012, 0.26, x, GROUND + 0.012, q, "#77756e", a));
        // Posters over posters.
        const W = WALL + 0.03;
        const paste = (list: [keyof typeof PRINT, number, number, number, number][]) =>
            list.forEach(([k, w, x, y, a], i) => printed.push(print(k, w, x, y, W + i * 0.012, a)));
        paste([
            ["p2", 1.6, -6.9, -0.1, 0.03],
            ["p5", 2, -8.7, 0.2, -0.05],
            ["p1", 1.6, -8.75, 1.75, -0.04],
            ["p4", 1.5, -9.9, 1.2, 0.05],
            ["p3", 1.55, -11.3, 1.5, -0.02],
            ["p6", 1.4, -10.6, -0.4, 0.06],
            ["p7", 1.15, -7.2, -0.35, -0.08],
            ["p4", 1.5, 6.6, -0.15, -0.04],
            ["p3", 1.6, 8.2, 0.3, 0.03],
            ["p2", 1.6, 9.8, 1.2, -0.03],
            ["p1", 1.6, 11.3, 1.1, 0.04],
            ["p6", 1.35, 8.1, 2.1, 0.05],
            ["p7", 1.1, 7.2, -1, 0.09]
        ]);
        printed.push(
            put(
                print("start", 1.44, 0, 0, 0),
                DECK.button.x,
                DECK.top + 0.145,
                DECK.button.z,
                -Math.PI / 2
            )
        );
        printed.push(print("plate", 4.6, 0, DECK.top - 0.36, DECK.half + 0.09));
        printed.push(print("bogen", 2.3, 0, 4.95, WALL + 0.12));
        root.add(new Mesh(merge(dark), black), new Mesh(merge(steel), metal));
        const paper = new MeshStandardMaterial({
            map: again(prints(), async () => prints()),
            roughness: 0.85
        });
        paper.onBeforeCompile = s => wash(s);
        root.add(new Mesh(merge(printed), paper));
        const paperCone = new MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.6,
            side: DoubleSide
        });
        paperCone.onBeforeCompile = s => wash(s);
        cones = new Mesh(merge(moving), paperCone);
        const drink = new MeshStandardMaterial({ vertexColors: true, roughness: 0.25 });
        drink.onBeforeCompile = s => wash(s);
        cups = new Mesh(merge(glasses), drink);
        // The way out. It has its own battery.
        const way = new Mesh(
            merge([print("exit", 1.24, 4.9, 1.0, WALL + 0.52)]),
            new MeshBasicMaterial({ map: paper.map, color: new Color(1.5, 1.7, 1.5) })
        );
        root.add(cones, cups, way);
        const row = new Mesh(
            new PlaneGeometry(2.24, 0.36).translate(0, top + 0.3, z + 0.565),
            new ShaderMaterial({
                uniforms: leds,
                vertexShader: `varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
                fragmentShader: `varying vec2 vU;uniform float level,power,alarm;
void main(){float n=vU.x*16.,i=floor(n);vec2 q=vec2(abs(fract(n)-.5),abs(fract(vU.y*2.)-.5));
float seg=step(q.x,.36)*step(q.y,.36),on=clamp(level-i+(vU.y>.5?.0:.35),0.,1.);
vec3 c=i<7.5?vec3(.62,.75,.06):i<9.5?vec3(1.,.5,.05):vec3(1.,.07,.02);
// Protect: the one light that comes on when everything else goes off.
float p=step(14.5,i)*step(.5,vU.y);
gl_FragColor=vec4(seg*(c*(.05+on*1.7*power)+vec3(1.4,.05,.02)*p*alarm)+.004,1.);
#include <colorspace_fragment>
}`
            })
        );
        root.add(row);
    };

    const window_ = () => {
        const s = new Shape()
            .moveTo(-2.35, 0.95)
            .lineTo(2.35, 0.95)
            .absellipse(0, 0.95, 2.35, 1.75, 0, Math.PI, false);
        const g = new ShapeGeometry(s, 24).translate(0, 0, WALL - ARCH.deep + 0.06),
            m = new ShaderMaterial({
                uniforms: fan,
                vertexShader: `varying vec2 vP;void main(){vP=position.xy-vec2(0.,.4);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
                fragmentShader: FAN
            });
        root.add(new Mesh(g, m));
    };

    const lamps = () => {
        const parts = [
            // Housing with cooling fins, open at the front, looking along +Z.
            put(
                lathe(
                    [
                        [0, -0.62],
                        [0.2, -0.6],
                        [0.3, -0.45],
                        [0.31, -0.3],
                        [0.36, -0.28],
                        [0.31, -0.24],
                        [0.31, -0.16],
                        [0.36, -0.14],
                        [0.31, -0.1],
                        [0.33, 0.2],
                        [0.4, 0.24],
                        [0.4, 0.34]
                    ],
                    20
                ).rotateX(Math.PI / 2),
                0,
                0,
                0,
                0,
                0,
                0,
                "#4a4844"
            )
        ];
        // Gel frame and four barn doors.
        for (let i = 0; i < 4; i++) {
            const a = (i * Math.PI) / 2,
                wide = i % 2 ? 0.62 : 0.8;
            parts.push(
                put(
                    put(
                        new BoxGeometry(wide, 0.5, 0.03),
                        0,
                        0.24,
                        0,
                        0.62,
                        0,
                        0,
                        i % 2 ? "#3b3935" : "#5a5750"
                    ),
                    Math.sin(a) * 0.42,
                    Math.cos(a) * 0.42,
                    0.4,
                    0,
                    0,
                    -a
                ),
                put(
                    new BoxGeometry(0.88, 0.07, 0.05),
                    Math.sin(a) * 0.42,
                    Math.cos(a) * 0.42,
                    0.37,
                    0,
                    0,
                    -a,
                    "#8f8d87"
                )
            );
        }
        const body = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 });
        body.onBeforeCompile = s => wash(s);
        bodies = new InstancedMesh(merge(parts), body, 3);
        gels = new InstancedMesh(
            new CylinderGeometry(0.36, 0.36, 0.02, 20).rotateX(Math.PI / 2).translate(0, 0, 0.36),
            new MeshBasicMaterial(),
            3
        );
        const cone = new CylinderGeometry(2.7, 0.34, BEAM, 40, 1, true)
            .rotateX(Math.PI / 2)
            .translate(0, 0, BEAM / 2 + 0.4);
        beams = new InstancedMesh(
            cone,
            new ShaderMaterial({
                uniforms: air,
                transparent: true,
                depthWrite: false,
                blending: AdditiveBlending,
                vertexShader: `varying vec3 vC,vW,vN;varying float vL;
void main(){vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);vW=w.xyz;vN=normalize(mat3(instanceMatrix)*normal);
vL=(position.z-.4)/${BEAM}.;vC=instanceColor;gl_Position=projectionMatrix*viewMatrix*w;}`,
                fragmentShader: `varying vec3 vC,vW,vN;varying float vL;uniform float time,power;
float h(vec3 v){return fract(sin(dot(v,vec3(41.3,289.1,97.7)))*43758.5);}
float q(vec3 v){vec3 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);
return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
void main(){float s=pow(abs(dot(normalize(vN),normalize(cameraPosition-vW))),2.2);
// Smoke only shows where light crosses it, and it drifts. It stays above the numbers.
float smoke=.45+.9*q(vW*.8+vec3(time*.12,-time*.05,time*.08))*q(vW*2.1-vec3(time*.2,0.,0.));
gl_FragColor=vec4(vC*s*smoke*pow(clamp(1.-vL,0.,1.),1.7)*smoothstep(1.7,3.,vW.y)*power*1.05,1.);
#include <colorspace_fragment>
}`
            }),
            3
        );
        beams.frustumCulled = bodies.frustumCulled = gels.frustumCulled = false;
        beams.renderOrder = 5;
        const c = new Color();
        LAMPS.forEach((l, i) => {
            gels.setColorAt(i, c.set(l.gel).multiplyScalar(1.5 * l.k));
            beams.setColorAt(i, c.set(l.gel).multiplyScalar(l.k));
        });
        root.add(bodies, gels, beams);
    };

    const sand = () => {
        // Ten decades of mortar let go of the bricks: thin threads from the inner edge of the arch, down to the speakers.
        const n = 260,
            r = rng(6),
            g = new BufferGeometry(),
            p = new Float32Array(n * 3),
            k = new Float32Array(n * 2);
        for (let i = 0; i < n; i++) {
            const c = i % 8,
                a = 0.5 + ((c + 0.5 + Math.sin(c * 5) * 0.3) / 8) * 2.15;
            p.set(
                [
                    Math.cos(a) * ARCH.w + (r() - 0.5) * 0.16,
                    ARCH.y + Math.sin(a) * ARCH.h,
                    WALL + 0.9 + r() * 0.1
                ],
                i * 3
            );
            k.set([r() * 3 + (c % 4) * 0.4, r()], i * 2);
        }
        g.setAttribute("position", new BufferAttribute(p, 3));
        g.setAttribute("k", new BufferAttribute(k, 2));
        dust = new Points(
            g,
            new ShaderMaterial({
                uniforms: fall,
                transparent: true,
                depthWrite: false,
                vertexShader: `attribute vec2 k;varying float a;uniform float time;
void main(){float t=max(0.,time-k.x);vec3 p=position;p.y-=t*(1.5+k.y*1.6)+t*t*1.3;p.x+=sin(t*3.+k.y*20.)*.05*t;
a=step(.001,t)*step(-2.7,p.y)*(.35+.5*k.y);vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=(2.4+k.y*2.6)*${site.low ? "1.25" : "1.4"};}`,
                fragmentShader: `varying float a;uniform float power;void main(){vec2 q=gl_PointCoord-.5;if(a<=0.||abs(q.x)>.2)discard;
gl_FragColor=vec4(vec3(.36,.085,.026)*(.08+.9*power),a);
#include <colorspace_fragment>
}`
            })
        );
        dust.frustumCulled = false;
        dust.visible = false;
        root.add(dust);
    };

    return {
        root,
        swings,
        /** Where the two coloured lamps really are, for the lights that belong to them. */
        lamps: LAMPS,
        /** Everything without a letter on it. */
        async shell() {
            black.onBeforeCompile = s => wash(s);
            const b = bricks(512);
            await site.breathe();
            walls(bakeBricks(b));
            await site.breathe();
            floor();
        },
        async furnish() {
            things();
            await site.breathe();
            window_();
            lamps();
            sand();
        },
        update(s: {
            dt: number;
            t: number;
            power: number;
            dark: number;
            /** 0..1, how far the cones are out. */ kick: number;
            level: number;
            /** Seconds since the train came, or less than 0. */ train: number;
            /** How long it takes. */ long: number;
            /** 0..1 */ shaking: number;
        }) {
            const { dt, t, power } = s;
            air.time.value = fan.time.value = t;
            air.power.value = power;
            fan.train.value = s.train < 0 ? -1 : s.train / s.long;
            glow.wash.value.set(power, power, power);
            leds.level.value = s.level;
            leds.power.value = 1 - s.dark;
            leds.alarm.value = s.dark;
            cones.position.z = s.kick;
            cups.position.set(
                Math.sin(t * 71) * 0.018 * s.shaking,
                Math.abs(Math.sin(t * 53)) * 0.022 * s.shaking,
                0
            );
            dust.visible = s.train >= 0 && s.train < s.long + 2;
            fall.time.value = s.train - 1;
            LAMPS.forEach((l, i) => {
                const w = swings[i]!;
                w.step(dt);
                O.position.set(l.x, l.y + 0.25, l.z);
                O.quaternion.identity();
                O.rotation.set(w.z, 0, w.x);
                V.set(0, -DROP, 0).applyQuaternion(O.quaternion).add(O.position);
                O.position.copy(V);
                V.set(l.to[0] - l.x, l.to[1] - l.y + DROP, l.to[2] - l.z).normalize();
                O.quaternion.multiply(Q.setFromUnitVectors(Z, V));
                O.updateMatrix();
                for (const m of [bodies, gels, beams]) m.setMatrixAt(i, O.matrix);
            });
            for (const m of [bodies, gels, beams]) m.instanceMatrix.needsUpdate = true;
            (gels.material as MeshBasicMaterial).color.setScalar(mix(0.012, 1, power));
        }
    };
}
