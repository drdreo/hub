/** Small company: a pigeon, a tray, beer crates to stand at, a napkin, steam and sleet. */
import {
    AdditiveBlending,
    CustomBlending,
    OneFactor,
    OneMinusSrcAlphaFactor,
    BoxGeometry,
    BufferAttribute,
    BufferGeometry,
    Color,
    CylinderGeometry,
    DoubleSide,
    Group,
    IcosahedronGeometry,
    InstancedMesh,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    ShaderMaterial,
    SphereGeometry,
    Vector3
} from "three";
import { MAX_PLAYERS } from "../../game/engine.ts";
import {
    calm,
    clamp,
    lathe,
    merge,
    mix,
    noise,
    paint,
    picture,
    put,
    rng,
    smooth,
    TAU
} from "../kit.ts";
import { FONT } from "./steel.ts";

/** Colour from a function of the place, for feathers and crusts. */
function dye(g: BufferGeometry, by: (p: Vector3, c: Color) => void) {
    const p = g.getAttribute("position"),
        a = new Float32Array(p.count * 3),
        v = new Vector3(),
        c = new Color();
    for (let i = 0; i < p.count; i++) {
        by(v.fromBufferAttribute(p, i), c);
        a.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("color", new BufferAttribute(a, 3));
    return g;
}

// ------------------------------------------------------------------------------------------------ the pigeon
/** It should be asleep. It nods off, too, and then somebody slams a cup on the table. */
export class Pigeon {
    readonly root = new Group();
    private body: Mesh;
    private head: Mesh;
    private lids: Mesh;
    private sleep = 0.6;
    private hop = 0;
    private away = 0;
    private peck = 0;
    constructor(
        /** Where it stands when nothing happens. */ public x: number,
        readonly y: number,
        public z: number,
        readonly home: number
    ) {
        const mat = new MeshStandardMaterial({
                vertexColors: true,
                roughness: 0.62,
                envMapIntensity: 0.6
            }),
            grey = new Color("#6c7985"),
            // One drop of a bird, turned on a lathe, with the wings painted on as they lie when it is cold.
            belly = (() => {
                const g = lathe(
                    [
                        [0.02, -0.82],
                        [0.13, -0.74],
                        [0.24, -0.52],
                        [0.36, -0.24],
                        [0.44, 0.06],
                        [0.44, 0.28],
                        [0.35, 0.48],
                        [0.2, 0.6],
                        [0.02, 0.64]
                    ],
                    28
                ).rotateX(Math.PI / 2);
                return dye(put(g, 0, 0.66, 0, -0.34, 0, 0, undefined, 1, 0.94, 1), (p, c) => {
                    const side = Math.abs(p.x),
                        y = p.y - 0.66,
                        wing =
                            smooth(0.05, 0.12, side) *
                            smooth(-0.24, -0.12, y) *
                            smooth(0.36, 0.26, p.z),
                        // Two bars, the badge of the plain town pigeon.
                        bar = (z: number) => smooth(0.065, 0.03, Math.abs(p.z + z + side * 0.25));
                    c.set("#77848f").lerp(new Color("#4c5863"), smooth(0.25, 0.5, p.z));
                    c.lerp(new Color("#a9b5bf"), wing);
                    c.lerp(
                        new Color("#14181d"),
                        wing * Math.max(bar(0.13), bar(0.33)) * smooth(0.1, 0.16, side + y * 0.3)
                    );
                    c.lerp(new Color("#23292f"), smooth(-0.5, -0.72, p.z));
                    if (side < 0.13 && p.z < -0.3 && p.z > -0.56 && y > 0) c.set("#e6eaec");
                });
            })(),
            tail = dye(put(new BoxGeometry(0.3, 0.04, 0.46, 1, 1, 4), 0, 0.42, -0.9, 0.12), (p, c) =>
                c.set(p.z < -1.02 ? "#14181d" : "#5b6772")
            ),
            legs = [-1, 1].flatMap(s => [
                paint(
                    put(new CylinderGeometry(0.035, 0.035, 0.32, 6), s * 0.15, 0.16, 0.02),
                    "#c4534a"
                ),
                ...[-0.5, 0, 0.5].map(a =>
                    paint(
                        put(
                            new BoxGeometry(0.035, 0.03, 0.2),
                            s * 0.15 + Math.sin(a) * 0.08,
                            0.02,
                            0.1,
                            0,
                            a
                        ),
                        "#c4534a"
                    )
                )
            ]);
        this.body = new Mesh(merge([belly, tail, ...legs]), mat);
        // Head and neck turn as one. Zero is the shoulder.
        const neck = dye(
            put(new CylinderGeometry(0.17, 0.33, 0.62, 18, 6, true), 0, 0.14, 0.02, 0.22),
            (p, c) => {
                const k = clamp((p.y + 0.16) / 0.6);
                // Petrol, seen from the right side it is violet.
                c.set("#1f6a58")
                    .lerp(new Color("#6d2f78"), smooth(0.45, 0.95, k + p.x * 0.8))
                    .lerp(grey, smooth(0.85, 1.1, k));
            }
        );
        this.head = new Mesh(
            merge([
                neck,
                paint(
                    put(
                        new SphereGeometry(0.225, 16, 12),
                        0,
                        0.45,
                        0.12,
                        0,
                        0,
                        0,
                        undefined,
                        0.92,
                        0.95,
                        1.08
                    ),
                    "#66727e"
                ),
                paint(
                    put(new CylinderGeometry(0.012, 0.055, 0.22, 8), 0, 0.4, 0.42, Math.PI / 2 + 0.25),
                    "#2a2c30"
                ),
                paint(put(new SphereGeometry(0.055, 8, 6), 0, 0.45, 0.34), "#e9e6dc"),
                ...[-1, 1].flatMap(s => [
                    paint(put(new SphereGeometry(0.075, 10, 8), s * 0.165, 0.5, 0.2), "#ff7a1a"),
                    paint(put(new SphereGeometry(0.045, 8, 6), s * 0.215, 0.505, 0.215), "#0a0a0a")
                ])
            ]),
            mat
        );
        this.head.position.set(0, 0.88, 0.36);
        this.lids = new Mesh(
            merge(
                [-1, 1].map(s =>
                    paint(put(new SphereGeometry(0.088, 10, 8), s * 0.168, 0.5, 0.2), "#aeb8c2")
                )
            ),
            mat
        );
        this.head.add(this.lids);
        this.body.castShadow = false;
        this.root.add(this.body, this.head);
        this.root.position.set(x, y, z);
        this.root.rotation.y = home;
        this.root.scale.setScalar(1.12);
    }
    /** A cup came down, or worse. */
    wake(k: number) {
        this.sleep = Math.max(0, this.sleep - k);
        if (!calm) this.hop = Math.max(this.hop, k);
    }
    flee() {
        this.sleep = 0;
        if (!calm) this.away = 1;
    }
    update(dt: number, t: number, heat: number) {
        this.sleep = clamp(this.sleep + dt * (heat > 0.05 ? -0.7 : 0.09));
        this.hop = Math.max(0, this.hop - dt * 2.6);
        this.away = Math.max(0, this.away - dt * 0.42);
        // Nodding: the head sinks, sinks, and jerks up.
        const nod =
                this.sleep > 0.55 ? smooth(0.55, 1, this.sleep) * (0.7 + 0.3 * Math.sin(t * 0.9)) : 0,
            still = calm ? 0 : 1,
            beat = Math.floor(t * 0.7),
            look = (noise(beat * 0.73, 5) - 0.5) * 1.7 * (1 - nod) * still * (1 - heat);
        this.peck =
            this.sleep < 0.3 && heat < 0.05 && noise(beat * 0.61, 9) > 0.7
                ? Math.abs(Math.sin(t * 4.4)) * still
                : this.peck * 0.9;
        this.head.rotation.set(
            nod * 0.75 + this.peck * 1.15,
            mix(this.head.rotation.y, look + heat * 0.55, Math.min(1, dt * 12)),
            heat * 0.32 * still
        );
        this.head.position.y = 0.88 - nod * 0.16 - this.peck * 0.2 + heat * 0.09;
        this.head.position.z = 0.36 + (this.peck > 0.05 ? this.peck * 0.12 : 0);
        this.lids.scale.setScalar(this.sleep > 0.5 ? 1 : (t * 0.31) % 1 < 0.03 ? 1 : 0.55);
        // Fluffed up while it dozes, thin with fear.
        const puff = 1 + nod * 0.1 - heat * 0.09;
        this.body.scale.set(puff, 1 + nod * 0.03 + heat * 0.05, puff);
        const a = this.away,
            j = a > 0 ? Math.sin(Math.min(1, (1 - a) * 3.2) * Math.PI) : 0,
            off = a > 0 ? smooth(1, 0.75, a) * smooth(0, 0.35, a) : 0;
        this.root.position.set(
            this.x - off * 0.75,
            this.y + Math.sin(this.hop * Math.PI) * 0.16 + j * 0.8,
            this.z - off * 0.5
        );
        this.root.rotation.y = this.home + off * 0.9;
    }
}

// ------------------------------------------------------------------------------------------------ on the table
/** One Käsekrainer, cut up. The first piece is always too hot. */
export function tray() {
    const gs: BufferGeometry[] = [],
        r = rng(15),
        W = 1.16,
        D = 0.66,
        add = (g: BufferGeometry, c?: string) => void gs.push(c ? paint(g, c) : g);
    // Folded cardboard with a crimped edge.
    {
        const g = new PlaneGeometry(2, 2, 40, 24).rotateX(-Math.PI / 2),
            p = g.getAttribute("position");
        for (let i = 0; i < p.count; i++) {
            const u = p.getX(i),
                v = p.getZ(i),
                e = Math.pow(Math.abs(u) ** 6 + Math.abs(v) ** 6, 1 / 6),
                k = e > 0 ? Math.max(Math.abs(u), Math.abs(v)) / e : 1,
                up = smooth(0.8, 1, Math.max(Math.abs(u), Math.abs(v))),
                a = Math.atan2(v, u);
            p.setXYZ(
                i,
                u * k * W * (1 + up * 0.03),
                0.02 + up * (0.15 + 0.02 * Math.sin(a * 46)),
                v * k * D * (1 + up * 0.05)
            );
        }
        g.computeVertexNormals();
        add(
            dye(g, (p, c) => {
                // Fat finds its way through paper.
                c.set("#f2ece0").lerp(
                    new Color("#c9a877"),
                    smooth(0.5, 0.75, noise(p.x * 3 + 4, p.z * 3 + 9)) * 0.55 * smooth(0.06, 0.02, p.y)
                );
            })
        );
    }
    /** A thick slice. It lies on its back, so the cut looks at us: pink meat, molten cheese, brown skin. */
    const slice = (x: number, z: number, ry: number, lean: number) => {
        const L = 0.2,
            R = 0.21,
            y = 0.17;
        add(
            put(new CylinderGeometry(R, R * 0.97, L, 20, 1, true), x, y, z, lean, ry, 0),
            r() > 0.5 ? "#8f3413" : "#7a2a10"
        );
        const cut = new CylinderGeometry(R * 0.95, R * 0.99, 0.03, 20);
        dye(cut, (_, c) => c.set("#d9805c"));
        add(put(cut.translate(0, L / 2, 0), x, y, z, lean, ry, 0));
        // The cheese, which is why people come.
        for (let i = 0; i < 5; i++) {
            const a = r() * TAU,
                d = 0.03 + r() * 0.12,
                s = 0.028 + r() * 0.026;
            add(
                put(
                    new SphereGeometry(s, 7, 5).translate(
                        Math.cos(a) * d,
                        L / 2 + 0.012,
                        Math.sin(a) * d
                    ),
                    x,
                    y,
                    z,
                    lean,
                    ry,
                    0
                ),
                "#ffc936"
            );
        }
    };
    for (let i = 0; i < 5; i++)
        slice(-0.84 + i * 0.29, -0.3 + Math.sin(i * 1.9) * 0.04, (r() - 0.5) * 0.5, 0.42 + r() * 0.12);
    for (let i = 0; i < 3; i++)
        slice(-0.8 + i * 0.3, 0.2 + (i % 2) * 0.06, (r() - 0.5) * 0.7, 0.36 + r() * 0.14);
    // The end with the knot. Somebody always wants it, and nobody says so.
    add(
        put(new SphereGeometry(0.2, 16, 10), 0.62, 0.2, -0.36, 0, 0.5, 0, undefined, 1.25, 0.95, 0.95),
        "#7a2a10"
    );
    add(put(new SphereGeometry(0.06, 8, 6), 0.87, 0.2, -0.5), "#4d1a0b");
    // Sweet mustard, with grain. Horseradish, a small haystack.
    {
        const g = new SphereGeometry(0.3, 20, 10),
            p = g.getAttribute("position");
        for (let i = 0; i < p.count; i++) {
            const k = 1 + (noise(p.getX(i) * 6 + 3, p.getZ(i) * 6 + 3) - 0.5) * 0.4;
            p.setXYZ(i, p.getX(i) * k * 1.1, Math.max(0, p.getY(i)) * 0.42, p.getZ(i) * k * 0.8);
        }
        g.computeVertexNormals();
        add(put(g, 0.24, 0.03, 0.34, 0, 0.3, 0, undefined, 0.85, 1, 0.8), "#c47c12");
    }
    for (let i = 0; i < 70; i++) {
        const a = r() * TAU,
            R = r() * 0.3,
            y = 0.05 + (0.3 - R) * 0.5 * r();
        add(
            put(
                new BoxGeometry(0.2 + r() * 0.12, 0.018, 0.022),
                0.76 + Math.cos(a) * R * 0.85,
                y,
                0.06 + Math.sin(a) * R * 1.1,
                (r() - 0.5) * 0.5,
                r() * 3,
                (r() - 0.5) * 0.7
            ),
            r() > 0.3 ? "#fffdf2" : "#e4e0c6"
        );
    }
    // The fork: wood, two teeth, stuck into piece number four.
    const fork = [
        put(new BoxGeometry(0.12, 0.028, 0.72), 0, 0, 0.36),
        put(new BoxGeometry(0.045, 0.028, 0.2), -0.037, 0, -0.08),
        put(new BoxGeometry(0.045, 0.028, 0.2), 0.037, 0, -0.08)
    ];
    for (const g of fork) add(put(g, 0.05, 0.4, -0.26, -0.8, 0.9, 0), "#d8b27a");
    const m = new Mesh(
        merge(gs),
        new MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.42,
            side: DoubleSide,
            envMapIntensity: 0.8
        })
    );
    m.castShadow = m.receiveShadow = true;
    return m;
}

/** Follows the count when it gets turned down, and takes the sauce with it. */
export function napkin() {
    const g = new IcosahedronGeometry(0.5, 5),
        p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
            y = p.getY(i),
            z = p.getZ(i),
            f =
                Math.abs(noise(x * 5 + 9, y * 5 + z * 4 + 20) - 0.5) +
                Math.abs(noise(z * 7 + 40, x * 6 - y * 5 + 70) - 0.5) * 0.7,
            k = 0.72 + f * 0.85;
        p.setXYZ(i, x * k * 1.15, y * k * 0.72, z * k);
    }
    g.computeVertexNormals();
    dye(g, (v, c) => {
        c.set("#f6f3ec").lerp(
            new Color(noise(v.x * 5, v.z * 5 + 9) > 0.55 ? "#d99a1c" : "#b3150f"),
            Math.max(
                smooth(-0.08, -0.26, v.y) * 0.8,
                smooth(0.6, 0.75, noise(v.x * 4 + 60, v.z * 4 + 30)) * 0.85
            )
        );
    });
    const m = new Mesh(
        g,
        new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true })
    );
    m.castShadow = true;
    m.visible = false;
    return m;
}

// ------------------------------------------------------------------------------------------------ to stand at
/** Two empty crates each, upside down. Nobody brought chairs. */
export function crates() {
    const gs: BufferGeometry[] = [],
        W = 1.42,
        D = 1.08,
        H = 0.9,
        plain = (g: BufferGeometry, k: number) => {
            const uv = g.getAttribute("uv");
            for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.02, 0.02);
            return paint(
                g,
                `#${Math.round(k * 255)
                    .toString(16)
                    .padStart(2, "0")
                    .repeat(3)}`
            );
        };
    for (const [y, turn] of [
        [0, 0.05],
        [-H - 0.05, -0.07]
    ] as const) {
        const one: BufferGeometry[] = [];
        for (const sx of [-1, 1])
            for (const sz of [-1, 1])
                one.push(
                    plain(
                        put(
                            new BoxGeometry(0.16, H, 0.16),
                            sx * (W / 2 - 0.08),
                            -H / 2,
                            sz * (D / 2 - 0.08)
                        ),
                        0.85
                    )
                );
        for (const [h, at] of [
            [0.13, -0.07],
            [0.3, -0.42],
            [0.13, -0.83]
        ] as const) {
            for (const s of [-1, 1]) {
                one.push(plain(put(new BoxGeometry(0.06, h, D), s * (W / 2 - 0.03), at, 0), 0.95));
                const side = put(new BoxGeometry(W, h, 0.06), 0, at, s * (D / 2 - 0.03));
                if (h > 0.2) {
                    // The name of the brewery, upside down like everything about it.
                    const uv = side.getAttribute("uv");
                    for (let i = 0; i < uv.count; i++) {
                        const face = Math.floor(i / 4),
                            printed = face === (s > 0 ? 4 : 5);
                        uv.setXY(
                            i,
                            printed ? 1 - uv.getX(i) : 0.02,
                            printed ? 0.1 + (1 - uv.getY(i)) * 0.9 : 0.02
                        );
                    }
                    one.push(paint(side, "#f2f2f2"));
                } else one.push(plain(side, 0.95));
            }
        }
        one.push(plain(put(new BoxGeometry(W - 0.14, H - 0.06, D - 0.14), 0, -H / 2, 0), 0.13));
        // The bottom, now the top: ribs.
        for (let i = 0; i < 6; i++)
            one.push(
                plain(
                    put(
                        new BoxGeometry(0.05, 0.05, D - 0.1),
                        -W / 2 + 0.2 + (i * (W - 0.4)) / 5,
                        -0.02,
                        0
                    ),
                    0.9
                )
            );
        for (let i = 0; i < 4; i++)
            one.push(
                plain(
                    put(
                        new BoxGeometry(W - 0.1, 0.05, 0.05),
                        0,
                        -0.02,
                        -D / 2 + 0.2 + (i * (D - 0.4)) / 3
                    ),
                    0.9
                )
            );
        for (const g of one) gs.push(put(g, 0, y, 0, 0, turn));
    }
    const map = picture(256, 64, g => {
            g.fillStyle = "#fff";
            g.fillRect(0, 0, 256, 64);
            g.fillStyle = "#fff";
            g.fillRect(0, 0, 256, 58);
            g.fillStyle = "#1c1410";
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.font = `400 40px ${FONT}`;
            g.fillText("SCHÄDLBRÄU", 128, 30, 236);
        }),
        m = new InstancedMesh(
            merge(gs),
            new MeshStandardMaterial({ map, vertexColors: true, roughness: 0.55 }),
            MAX_PLAYERS
        ),
        c = new Color(),
        paints = ["#c21d12", "#e3a413", "#1f6a43", "#c21d12", "#2c5f94", "#e3a413", "#7a4a26"];
    for (let i = 0; i < MAX_PLAYERS; i++) m.setColorAt(i, c.set(paints[i % paints.length]!));
    m.castShadow = m.receiveShadow = true;
    const shade = new InstancedMesh(
        new PlaneGeometry(2.9, 2.5).rotateX(-Math.PI / 2).translate(0, -1.88, 0),
        new MeshBasicMaterial({
            map: picture(64, 64, g => {
                const f = g.createRadialGradient(32, 32, 8, 32, 32, 31);
                f.addColorStop(0, "rgba(0,0,0,.85)");
                f.addColorStop(1, "rgba(0,0,0,0)");
                g.fillStyle = f;
                g.fillRect(0, 0, 64, 64);
            }),
            transparent: true,
            depthWrite: false
        }),
        MAX_PLAYERS
    );
    return [m, shade];
}

// ------------------------------------------------------------------------------------------------ air
/** Steam over the kettle and a thread of it over the tray. */
export function steam() {
    const quad = (w: number, h: number, x: number, y: number, z: number, k: number, seed: number) => {
            const g = new PlaneGeometry(w, h).translate(0, h / 2, 0),
                n = g.getAttribute("position").count;
            g.setAttribute(
                "k",
                new BufferAttribute(
                    new Float32Array(Array.from({ length: n * 2 }, (_, i) => (i % 2 ? seed : k))),
                    2
                )
            );
            // The big one stands upright, or it would lean into the awning.
            return put(g, x, y, z, k < 1 ? -0.5 : 0);
        },
        u = { t: { value: 0 }, power: { value: 1 }, much: { value: 1 } },
        m = new Mesh(
            merge([quad(3.8, 5.4, 0, 0.12, -7.75, 1, 0), quad(1.5, 1.2, -0.85, 0.3, 4.1, 0.26, 7)]),
            new ShaderMaterial({
                transparent: true,
                depthWrite: false,
                blending: CustomBlending,
                blendSrc: OneFactor,
                blendDst: OneMinusSrcAlphaFactor,
                uniforms: u,
                vertexShader: `attribute vec2 k;varying vec2 v,o;void main(){v=uv;o=k;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
                fragmentShader: `varying vec2 v,o;uniform float t,power,much;
float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float q(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){float y=v.y,x=(v.x-.5)*2.;vec2 p=vec2(x*1.6+o.y,y*2.6-t*.62);
x+=(q(p*.9+3.)-.5)*(.25+y*1.1);
float w=.20+y*.55,b=exp(-x*x/(w*w));
float d=q(p*1.7+q(p*1.3)*1.4)*.62+q(p*3.7+5.)*.38;
float a=b*smoothstep(.30,.95,d+.14*(1.-y))*smoothstep(0.,.10,y)*smoothstep(1.,.35,y);
vec3 c=mix(vec3(1.,.86,.64)*(.25+.75*power),vec3(.52,.58,.66)*(.35+.65*power),smoothstep(.25,.95,y));
float z=min(.85,a*o.x*much*1.1);gl_FragColor=vec4(c*z,z*.8);}`
            })
        );
    m.renderOrder = 5;
    m.frustumCulled = false;
    return { mesh: m, u };
}

/** Half rain, half snow, and only where the awning ends. */
export function sleet(n: number) {
    const r = rng(23),
        p = new Float32Array(n * 6 * 3),
        s = new Float32Array(n * 6 * 3),
        corner = [
            [-1, 0],
            [1, 0],
            [1, 1],
            [-1, 0],
            [1, 1],
            [-1, 1]
        ] as const;
    for (let i = 0; i < n; i++) {
        let x: number, z: number;
        do {
            x = (r() - 0.5) * 34;
            z = -30 + r() * 40;
        } while (Math.abs(x) < 6.3 && z > -12.6);
        const y = r(),
            wet = r();
        for (let k = 0; k < 6; k++) {
            p.set([x, y, z], (i * 6 + k) * 3);
            s.set([corner[k]![0], corner[k]![1], wet], (i * 6 + k) * 3);
        }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(p, 3));
    g.setAttribute("s", new BufferAttribute(s, 3));
    const u = { t: { value: 0 }, power: { value: 1 }, car: { value: 0 } },
        m = new Mesh(
            g,
            new ShaderMaterial({
                transparent: true,
                depthWrite: false,
                blending: AdditiveBlending,
                side: DoubleSide,
                uniforms: u,
                vertexShader: `attribute vec3 s;uniform float t,power,car;varying vec3 c;varying vec2 e;
void main(){float wet=s.z,H=17.,v=mix(3.2,9.5,wet*wet);
vec3 p=position;float y=mod(position.y*H-t*v,H);
p.y=y-2.7;p.x+=sin(t*.9+position.y*40.)*(1.-wet)*.35-y*.10;
float L=mix(.10,.62,wet*wet),W=mix(.055,.018,wet);
vec4 q=viewMatrix*vec4(p,1.);vec4 q2=viewMatrix*vec4(p+vec3(.10,1.,0.)*L,1.);
q=mix(q,q2,s.y);q.x+=s.x*W;e=vec2(s.x,s.y);
float near=1./(1.+dot(p-vec3(0.,1.,-8.),p-vec3(0.,1.,-8.))*.03);
c=vec3(.20,.27,.36)*mix(1.5,.75,wet)+vec3(1.,.74,.44)*near*power*1.5+vec3(1.,.93,.8)*car*.5;
gl_Position=projectionMatrix*q;}`,
                fragmentShader: `varying vec3 c;varying vec2 e;void main(){gl_FragColor=vec4(c*(1.-e.x*e.x)*smoothstep(0.,.3,e.y)*smoothstep(1.,.7,e.y),1.);}`
            })
        );
    m.frustumCulled = false;
    m.renderOrder = 4;
    return { mesh: m, u };
}
