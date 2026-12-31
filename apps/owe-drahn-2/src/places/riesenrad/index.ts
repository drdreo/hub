/**
 * A cabin of the old giant wheel, late on a clear day. The count is the height: every counted roll cranks the wheel
 * on, the chestnuts drop away, then the roofs, and at 15 there is mostly sky.
 *
 * The camera hangs far above the table and never looks up. So what the windows show is hung up like a set in a
 * theatre: it is moved and scaled around the camera, until the horizon lies where it should in the window frame.
 */
import {
    BoxGeometry,
    BufferAttribute,
    BufferGeometry,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DirectionalLight,
    DoubleSide,
    Group,
    HemisphereLight,
    InstancedMesh,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    MeshDepthMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    ShaderMaterial,
    SphereGeometry,
    SpotLight,
    TorusGeometry,
    Vector2,
    Vector3,
    type Texture
} from "three";
import { ToneMappingMode } from "postprocessing";
import { MAX_PLAYERS } from "../../game/engine.ts";
import {
    boxUv,
    calm,
    clamp,
    cyl,
    fonts,
    lathe,
    merge,
    mix,
    noise,
    paint,
    picture,
    planar,
    put,
    reflections,
    rng,
    Slab,
    smooth,
    Swing,
    TAU,
    wood
} from "../kit.ts";
import type { Look, Place, Site } from "../place.ts";
import { RING } from "../ring.ts";
import { outside, R, type Outside } from "./outside.ts";
import { Painter } from "./paint.ts";
import { sound, type Ear } from "./sound.ts";
import { count, FONT, paintwork, stencils, tableTop } from "./table.ts";

const WALL = -7.7,
    SIDE = 10.6,
    FLOOR = -2.7,
    SILL = -0.45,
    TOP = 5.1,
    BAY = 3.8,
    RED = "#c23a26",
    WHITE = "#fbf3e2",
    IRON = "#84463a",
    /** Towards the sun. */ SUN = new Vector3(-0.6, 0.66, -0.46).normalize(),
    /** Where the cabin hangs in the wheel. */ PIVOT = new Vector3(0, 7.6, WALL - 1.5);

export default function riesenrad(): Place {
    const root = new Group(),
        look: Look = {
            background: new Color("#69adb9"),
            fog: null,
            environment: null,
            environmentIntensity: 0.55,
            bloom: 0.4,
            bloomThreshold: 1.35,
            vignette: 0.28,
            tone: ToneMappingMode.NEUTRAL
        },
        ear: Ear = { high: 0, cue: [] },
        r = rng(3),
        sun = new DirectionalLight("#ffd79a", 0),
        sky = new HemisphereLight("#cfe2ea", "#b98a5e", 0),
        beam = new SpotLight("#ffe0a0", 0, 0, 0.25, 0.6, 2),
        /** The room lit by itself: sun off the floor and the far side. */ bounce =
            new DirectionalLight("#fff3e2", 0),
        gobo = new Group(),
        spokes = new Group(),
        wheel = new Group(),
        lamps: Group[] = [],
        sway = new Swing(5, 0.5),
        jolt = new Swing(26, 2.2),
        cam = new Vector3(),
        tint = new Color(),
        bulbHue = new Color(),
        others: { m: Mesh; at: number; x: number }[] = [];
    let out: Outside,
        bulbs: InstancedMesh<BufferGeometry, MeshBasicMaterial>,
        slots: { value: number },
        ink: Texture | undefined,
        arms: InstancedMesh,
        birds: InstancedMesh,
        balloon: Group,
        glass: MeshBasicMaterial,
        blind: MeshStandardMaterial,
        flame: MeshBasicMaterial,
        shown = -1,
        drift = 0,
        next = 14,
        rare: { what: "balloon" | "pigeons" | "wave"; t: number; x: number } | null = null,
        high = 0,
        turn = 0;

    /** Somewhere in the window frame, seen from where the camera is, but `f` times as far away. */
    const hang = (
        o: { position: Vector3; scale: Vector3 },
        x: number,
        y: number,
        f: number,
        size = 1
    ) => {
        o.position.set(cam.x + (x - cam.x) * f, cam.y + (y - cam.y) * f, cam.z + (WALL - cam.z) * f);
        o.scale.setScalar(f * size);
    };
    const start = (what: NonNullable<typeof rare>["what"]) => {
        rare = { what, t: 0, x: r() };
        // Whoever is nearest waves.
        if (what === "wave")
            others
                .reduce((a, b) => (Math.abs(b.at - high) < Math.abs(a.at - high) ? b : a))
                .m.add(arms);
        if (what === "pigeons") ear.cue.push("pigeons");
    };

    const cabin = async (site: Site, letters: Promise<void>) => {
        const { low, breathe } = site,
            paintTex = paintwork(low ? 256 : 512);
        await breathe();
        const plank = new Slab(512, 256);
        wood(plank, {
            planks: 3,
            dark: "#4a2f1c",
            mid: "#94673c",
            light: "#c79a63",
            seed: 9,
            rings: 5,
            gap: 0.8
        });
        await breathe();
        // Hundred years of shoes: pale tracks, dark along the gaps.
        plank.each((x, y, i) => {
            const n = noise(x / 60, y / 25);
            plank.scale(i, 0.82 + n * 0.34);
            plank.rough[i] = 0.62 + n * 0.25;
        });
        const boards = plank.bake(1.3, true);
        await breathe();
        const coat = new MeshStandardMaterial({
                map: paintTex.map,
                normalMap: paintTex.normalMap,
                normalScale: new Vector2(0.5, 0.5),
                roughness: 0.46,
                vertexColors: true
            }),
            brass = new MeshStandardMaterial({ color: "#d9a441", metalness: 1, roughness: 0.28 }),
            parts: BufferGeometry[] = [],
            metal: BufferGeometry[] = [],
            box = (
                w: number,
                h: number,
                d: number,
                x: number,
                y: number,
                z: number,
                c: string,
                ry = 0
            ) =>
                parts.push(
                    put(paint(boxUv(new BoxGeometry(w, h, d), 3, parts.length), c), x, y, z, 0, ry)
                );

        // Every board is its own piece of wood, or the same knots come back all over the floor.
        const lay: BufferGeometry[] = [],
            rows = 34,
            deep = 18 / rows;
        for (let j = 0; j < rows; j++)
            for (let x = -SIDE; x < SIDE - 0.05;) {
                // The first one is cut anywhere, the last one where the wall is.
                const w = Math.min(SIDE - x, (x > -SIDE ? 3.6 : 0.8) + r() * 3.4),
                    g = new PlaneGeometry(w - 0.03, deep - 0.008).rotateX(-Math.PI / 2),
                    uv = g.getAttribute("uv"),
                    u = r(),
                    v = Math.floor(r() * 3),
                    flip = r() < 0.5,
                    tone = 0.78 + r() * 0.3;
                for (let i = 0; i < 4; i++) {
                    const q = uv.getY(i);
                    uv.setXY(i, u + (uv.getX(i) * w) / 5, (v + (flip ? 1 - q : q)) / 3);
                }
                paint(g, "#ffffff");
                g.getAttribute("color").array.fill(tone);
                lay.push(g.translate(x + w / 2, 0, (j + 0.5) * deep - 9));
                x += w;
            }
        // Dirt of a hundred years in the joints.
        lay.push(
            paint(
                new PlaneGeometry(SIDE * 2, 18).rotateX(-Math.PI / 2).translate(0, -0.02, 0),
                "#1c130c"
            )
        );
        const floor = new Mesh(
            merge(lay),
            new MeshStandardMaterial({
                map: boards.map,
                normalMap: low ? null : boards.normalMap,
                roughness: 0.72,
                color: "#c6d0da",
                vertexColors: true
            })
        );
        floor.position.set(0, FLOOR, WALL + 9);
        floor.receiveShadow = true;

        /** One wall with windows: runs along `along` from its middle, the room is on its +z side. */
        const wall = (len: number, x: number, z: number, ry: number) => {
            const co = Math.cos(ry),
                si = Math.sin(ry),
                add = (w: number, h: number, d: number, u: number, y: number, v: number, c: string) =>
                    box(w, h, d, x + u * co + v * si, y, z - u * si + v * co, c, ry),
                n = Math.ceil(len / 0.55);
            for (let i = 0; i < n; i++)
                add(
                    len / n - 0.035,
                    SILL - FLOOR,
                    0.12,
                    (i + 0.5) * (len / n) - len / 2,
                    (SILL + FLOOR) / 2,
                    -0.05,
                    i % 7 === 3 ? "#b5321f" : RED
                );
            add(len, 0.34, 0.1, 0, FLOOR + 0.17, 0.05, "#7d2417");
            add(len, 0.14, 0.62, 0, SILL, 0.02, WHITE);
            add(len, 0.2, 0.34, 0, TOP + 0.1, 0, WHITE);
            add(len, 0.86, 0.2, 0, TOP + 0.62, -0.04, "#f4e2b8");
            add(len, 0.16, 0.44, 0, TOP + 1.12, 0, WHITE);
            const bays = Math.floor(len / BAY / 2);
            for (let i = -bays - 1; i <= bays; i++) {
                const u = (i + 0.5) * BAY;
                if (Math.abs(u) > len / 2 + 0.1) continue;
                add(0.4, TOP - SILL, 0.34, u, (TOP + SILL) / 2, 0, WHITE);
            }
            for (let i = -bays; i <= bays; i++) {
                const u = i * BAY,
                    w = BAY - 0.4;
                // The sash: a thin frame, and a bar for the top light.
                for (const s of [-1, 1])
                    add(0.1, TOP - SILL, 0.12, u + s * (w / 2 - 0.05), (TOP + SILL) / 2, -0.06, WHITE);
                add(w, 0.1, 0.12, u, SILL + 0.13, -0.06, WHITE);
                add(w, 0.1, 0.12, u, 3.95, -0.06, WHITE);
                add(0.08, TOP - 3.95, 0.1, u, (TOP + 3.95) / 2, -0.06, WHITE);
            }
            // Brass rail to hold on to, on brackets.
            metal.push(
                put(cyl(0.055, 0.055, len, 10), x + 0.42 * si, 0.42, z + 0.42 * co, 0, ry, Math.PI / 2)
            );
            for (let i = -bays - 1; i <= bays; i++) {
                const u = (i + 0.5) * BAY;
                metal.push(
                    put(
                        cyl(0.035, 0.05, 0.26, 8),
                        x + u * co + 0.3 * si,
                        0.42,
                        z - u * si + 0.3 * co,
                        Math.PI / 2,
                        ry,
                        0
                    )
                );
                metal.push(
                    put(
                        new SphereGeometry(0.085, 10, 8),
                        x + u * co + 0.42 * si,
                        0.42,
                        z - u * si + 0.42 * co
                    )
                );
            }
        };
        wall(SIDE * 2, 0, WALL, 0);
        wall(17, -SIDE, WALL + 8.5, Math.PI / 2);
        wall(17, SIDE, WALL + 8.5, -Math.PI / 2);
        // Corner posts.
        for (const s of [-1, 1])
            box(0.5, TOP - FLOOR + 1.2, 0.5, s * SIDE, (TOP + FLOOR + 1.2) / 2, WALL, WHITE);
        // The roof is cut away. Its edge still shows how it was arched.
        const arch = 18;
        for (let i = 0; i < arch; i++) {
            const a = (i / arch) * 2 - 1,
                b = ((i + 1) / arch) * 2 - 1,
                y = (k: number) => TOP + 1.2 + (1 - k * k) * 0.55,
                w = Math.hypot((b - a) * SIDE, y(b) - y(a)),
                g = new BoxGeometry(w + 0.03, 0.16, 0.34);
            parts.push(
                put(
                    paint(boxUv(g, 3, i), "#f4e4c0"),
                    ((a + b) / 2) * SIDE,
                    (y(a) + y(b)) / 2,
                    WALL,
                    0,
                    0,
                    Math.atan2(y(b) - y(a), (b - a) * SIDE)
                )
            );
            const h = (y(a) + y(b)) / 2 - TOP - 1.2;
            if (h > 0.06)
                box((b - a) * SIDE, h, 0.12, ((a + b) / 2) * SIDE, TOP + 1.2 + h / 2, WALL, WHITE);
        }
        // One iron leg under the table, bolted down.
        parts.push(
            put(
                paint(
                    boxUv(
                        lathe(
                            [
                                [1.7, FLOOR],
                                [1.6, FLOOR + 0.18],
                                [0.5, FLOOR + 0.34],
                                [0.36, FLOOR + 0.7],
                                [0.36, -0.9],
                                [1.2, -0.5]
                            ],
                            24
                        ),
                        3
                    ),
                    "#43504c"
                )
            )
        );
        const shell = new Mesh(merge(parts), coat);
        shell.receiveShadow = true;
        const shiny = new Mesh(merge(metal), brass);

        // Small brass lamps under the lintel. They tell how much it swings, and burn when it gets dark.
        const body = merge([
                put(cyl(0.022, 0.022, 0.62, 6), 0, -0.31, 0),
                put(cyl(0.06, 0.1, 0.1, 12), 0, -0.6, 0),
                put(cyl(0.09, 0.34, 0.2, 18, true), 0, -0.74, 0),
                put(new TorusGeometry(0.34, 0.022, 6, 20).rotateX(Math.PI / 2), 0, -0.84, 0)
            ]),
            globe = new SphereGeometry(0.19, 12, 8).translate(0, -0.95, 0);
        flame = new MeshBasicMaterial();
        const shade = brass.clone();
        shade.side = DoubleSide;
        for (const x of low ? [-0.55, BAY] : [-BAY * 2, 0, BAY, BAY * 2]) {
            const g = new Group();
            g.add(new Mesh(body, shade), new Mesh(globe, flame));
            g.position.set(x, TOP - 0.02, WALL + 0.6);
            lamps.push(g);
            root.add(g);
        }

        // Somebody pulled the blinds on the sunny side. The count is easier to read there, too.
        const cloth: BufferGeometry[] = [];
        for (const [i, low_] of [
            [-1, 2.25],
            [-2, 1.75]
        ] as const) {
            const w = BAY - 0.46,
                g = new PlaneGeometry(w, TOP - low_, 1, 1);
            cloth.push(put(paint(g, "#ffffff"), i * BAY, (TOP + low_) / 2, WALL + 0.06));
            cloth.push(
                put(paint(new BoxGeometry(w + 0.04, 0.12, 0.07), "#a8743f"), i * BAY, low_, WALL + 0.08)
            );
            cloth.push(
                put(paint(cyl(0.012, 0.012, 0.5, 5), "#e8d9b4"), i * BAY, low_ - 0.3, WALL + 0.1)
            );
            cloth.push(
                put(
                    paint(new TorusGeometry(0.07, 0.02, 6, 12), "#c79a4a"),
                    i * BAY,
                    low_ - 0.62,
                    WALL + 0.1
                )
            );
        }
        blind = new MeshStandardMaterial({
            color: "#f3e3bb",
            roughness: 0.95,
            vertexColors: true,
            emissive: "#ffdf9e",
            emissiveIntensity: 0.3
        });
        root.add(new Mesh(merge(cloth), blind));

        await breathe();
        await letters;
        // Lettering over the window and the enamel plate, one picture.
        const print = picture(1024, 256, g => {
                // The board over the window. Its left end stays free: the count stands there on tall phones.
                g.fillStyle = "#f0deb4";
                g.fillRect(0, 0, 1024, 84);
                g.textAlign = "center";
                g.textBaseline = "middle";
                g.font = `400 40px ${FONT}`;
                for (const [x, c] of [
                    [3, "#e0a836"],
                    [0, "#a3200f"]
                ] as const) {
                    g.fillStyle = c;
                    g.fillText("WAGGON 15 · 30 PERSONEN, KEINE HELDEN", 512 + x, 44 + x, 990);
                }
                // Enamel: thick white, blue border, chipped at the screws.
                g.save();
                g.translate(0, 90);
                g.fillStyle = "#1d4666";
                g.fillRect(0, 0, 330, 166);
                g.fillStyle = "#f7f3e6";
                g.fillRect(7, 7, 316, 152);
                g.fillStyle = "#1d4666";
                g.font = `400 25px ${FONT}`;
                g.fillText("BETRIEBSORDNUNG", 165, 30, 290);
                g.font = "600 17.500px Georgia, serif";
                [
                    "Aussteigen nur unten.",
                    "Schaukeln hilft nicht.",
                    "Über 15 haftet niemand.",
                    "Hinausspucken: 1 Leben."
                ].forEach((x, i) => g.fillText(x, 165, 59 + i * 26, 296));
                g.fillStyle = "#6e3a22";
                for (const [x, y] of [
                    [13, 13],
                    [317, 13],
                    [13, 153],
                    [317, 153]
                ] as const) {
                    g.beginPath();
                    g.arc(x, y, 5.5, 0, 7);
                    g.fill();
                }
                g.restore();
            }),
            part = (w: number, h: number, u0: number, v0: number, u1: number, v1: number) => {
                const g = new PlaneGeometry(w, h),
                    uv = g.getAttribute("uv");
                for (let i = 0; i < 4; i++)
                    uv.setXY(i, mix(u0, u1, uv.getX(i)), mix(v0, v1, uv.getY(i)));
                return g;
            };
        const signs = new Mesh(
            merge([
                put(part(7.5, 0.615, 0, 1 - 84 / 256, 1, 1), 1.55, TOP + 0.62, WALL + 0.075),
                // Nobody could read the rules on a phone.
                ...(low
                    ? []
                    : [put(part(1.5, 0.755, 0, 0, 330 / 1024, 166 / 256), -BAY / 2, 3.3, WALL + 0.25)])
            ]),
            new MeshStandardMaterial({ map: print, roughness: 0.35 })
        );

        // Glass: only its few hard glints.
        glass = new MeshBasicMaterial({
            color: "#fff4d8",
            transparent: true,
            opacity: 0.1,
            depthWrite: false
        });
        const glints: BufferGeometry[] = [];
        for (let i = -2; i <= 2; i++)
            for (const [o, w] of [
                [-0.6, 0.5],
                [0.1, 0.16]
            ] as const) {
                const g = new BufferGeometry(),
                    x = i * BAY + o,
                    y0 = SILL + 0.2,
                    y1 = 3.9;
                g.setAttribute(
                    "position",
                    new BufferAttribute(
                        new Float32Array([
                            x - 0.8,
                            y0,
                            0,
                            x - 0.8 + w,
                            y0,
                            0,
                            x + 0.8 + w,
                            y1,
                            0,
                            x - 0.8,
                            y0,
                            0,
                            x + 0.8 + w,
                            y1,
                            0,
                            x + 0.8,
                            y1,
                            0
                        ]),
                        3
                    )
                );
                glints.push(g);
            }
        const panes = new Mesh(merge(glints), glass);
        panes.position.z = WALL - 0.08;
        root.add(floor, shell, shiny, signs, panes);
        return { coat, brass };
    };

    const table = async (site: Site, brass: MeshStandardMaterial) => {
        const { low, breathe } = site,
            tex = await tableTop(low ? 1024 : 1536, breathe);
        await breathe();
        const face = new MeshStandardMaterial({
                ...tex,
                roughness: 1,
                normalScale: new Vector2(0.6, 0.6),
                envMapIntensity: 0.5
            }),
            top = new Mesh(
                planar(new CircleGeometry(4.98, low ? 72 : 128).rotateX(-Math.PI / 2), 5),
                face
            ),
            rim = new Mesh(
                lathe(
                    [
                        [4.96, 0],
                        [4.98, 0.05],
                        [5.06, 0.075],
                        [5.3, 0.06],
                        [5.38, -0.02],
                        [5.38, -0.34],
                        [5.28, -0.44],
                        [4.9, -0.46]
                    ],
                    low ? 72 : 128
                ),
                new MeshStandardMaterial({ color: "#a52717", roughness: 0.34 })
            ),
            band = new Mesh(
                merge([
                    new TorusGeometry(5.385, 0.035, 6, low ? 72 : 128)
                        .rotateX(Math.PI / 2)
                        .translate(0, -0.1, 0),
                    new TorusGeometry(5.385, 0.035, 6, low ? 72 : 128)
                        .rotateX(Math.PI / 2)
                        .translate(0, -0.3, 0),
                    ...Array.from({ length: 16 }, (_, n) =>
                        put(
                            cyl(0.13, 0.16, 0.06, 14),
                            Math.cos(RING.at(n)) * 5.18,
                            0.085,
                            Math.sin(RING.at(n)) * 5.18
                        )
                    )
                ]),
                brass
            );
        top.receiveShadow = rim.receiveShadow = true;
        rim.castShadow = true;
        bulbs = new InstancedMesh(
            new SphereGeometry(0.105, 12, 8).scale(1, 0.9, 1),
            new MeshBasicMaterial(),
            16
        );
        const M = new Matrix4();
        for (let n = 0; n < 16; n++) {
            bulbs.setMatrixAt(
                n,
                M.makeTranslation(Math.cos(RING.at(n)) * 5.18, 0.17, Math.sin(RING.at(n)) * 5.18)
            );
            bulbs.setColorAt(n, bulbHue.set("#000"));
        }
        bulbs.frustumCulled = false;
        ink = stencils(low ? 1024 : 2048);
        slots = count(face, ink);
        root.add(top, rim, band, bulbs);
    };

    /** The wheel itself: a riveted lattice that turns about the bolt our cabin hangs on. */
    const iron = (coat: MeshStandardMaterial, low: boolean) => {
        const parts: BufferGeometry[] = [],
            bar = (x0: number, y0: number, x1: number, y1: number, w: number, z = 0, d = 0.16) =>
                parts.push(
                    put(
                        paint(
                            boxUv(new BoxGeometry(Math.hypot(x1 - x0, y1 - y0), w, d), 3, parts.length),
                            IRON
                        ),
                        (x0 + x1) / 2,
                        (y0 + y1) / 2,
                        z,
                        0,
                        0,
                        Math.atan2(y1 - y0, x1 - x0)
                    )
                ),
            BIG = 36,
            at = (a: number, q: number) => [Math.sin(a) * q, BIG - Math.cos(a) * q] as const,
            n = 9,
            s = 0.052;
        for (let i = -n; i < n; i++) {
            const a = i * s,
                b = (i + 1) * s,
                [x0, y0] = at(a, BIG + 0.55),
                [x1, y1] = at(b, BIG + 0.55),
                [u0, v0] = at(a, BIG - 0.55),
                [u1, v1] = at(b, BIG - 0.55);
            bar(x0, y0, x1, y1, 0.2);
            bar(u0, v0, u1, v1, 0.2);
            bar(x0, y0, u1, v1, 0.09, 0.05, 0.05);
            bar(u0, v0, x1, y1, 0.09, -0.05, 0.05);
            bar(x0, y0, u0, v0, 0.13);
            for (const [x, y] of [
                [x0, y0],
                [u0, v0]
            ] as const) {
                parts.push(
                    put(
                        paint(boxUv(new BoxGeometry(0.52, 0.46, 0.05), 3, i + 20), IRON),
                        x,
                        y,
                        0.1,
                        0,
                        0,
                        a
                    )
                );
                for (const [e, f] of [
                    [-0.18, -0.14],
                    [0, -0.14],
                    [0.18, -0.14],
                    [-0.18, 0.14],
                    [0, 0.14],
                    [0.18, 0.14]
                ] as const)
                    parts.push(
                        put(
                            paint(
                                boxUv(
                                    new SphereGeometry(0.042, 6, 3, 0, TAU, 0, Math.PI / 2).rotateX(
                                        Math.PI / 2
                                    ),
                                    3
                                ),
                                "#a3604f"
                            ),
                            x + e * Math.cos(a) - f * Math.sin(a),
                            y + e * Math.sin(a) + f * Math.cos(a),
                            0.125
                        )
                    );
            }
            // Every other joint holds a spoke.
            if (i % 2 === 0) {
                const [p, q] = at(a, 8);
                bar(u0, v0, p, q, 0.07, 0, 0.07);
            }
        }
        const m = new Mesh(merge(parts), coat);
        m.frustumCulled = false;
        wheel.add(m);
        wheel.position.copy(PIVOT);
        // Fork and bolt. These stay upright, as the cabin does.
        const hang: BufferGeometry[] = [],
            y0 = TOP + 1.6 - PIVOT.y,
            add = (g: BufferGeometry, c: string, x: number, y: number, z: number, rz = 0) =>
                hang.push(put(paint(boxUv(g, 3), c), x, y, z, 0, 0, rz));
        for (const s of [-1, 1])
            add(new BoxGeometry(0.22, 1.9, 0.2), IRON, s * 0.52, y0 / 2 + 0.05, 0.35, -s * 0.42);
        add(new CylinderGeometry(0.42, 0.42, 0.4, 20).rotateX(Math.PI / 2), IRON, 0, 0, 0.3);
        add(new CylinderGeometry(0.2, 0.2, 0.56, 6).rotateX(Math.PI / 2), "#d8a24a", 0, 0, 0.32);
        const fork = new Mesh(merge(hang), coat);
        fork.position.copy(PIVOT);
        root.add(wheel, fork);
        void low;
    };

    /** What throws the shadows on the table is not the real wall but a stencil in the sun, so they fall well. */
    const stencil = () => {
        const H = 9,
            hidden = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide }),
            bars: BufferGeometry[] = [],
            bar = (x: number, z: number, len: number, w: number, a: number) =>
                bars.push(put(new BoxGeometry(len, 0.04, w), x, 0, z, 0, -a)),
            slant = Math.atan2(-SUN.z, -SUN.x);
        // Window posts run with the sun, sills and rails across it.
        for (let i = -4; i <= 4; i++) bar(i * 1.1, i * 4.1, 44, i % 2 ? 0.34 : 0.62, slant);
        for (let i = -4; i <= 4; i++) bar(i * 5.3, 0, 34, i % 2 ? 0.26 : 0.8, Math.PI / 2);
        const grid = new Mesh(merge(bars), hidden);
        const rods: BufferGeometry[] = [];
        for (let i = 0; i < 7; i++) {
            const a = (i / 7) * Math.PI;
            rods.push(put(new BoxGeometry(60, 0.04, i % 3 ? 0.16 : 0.3), 0, 0.3, 0, 0, a));
        }
        const fan = new Mesh(merge(rods), hidden);
        // No bar falls on the ring: there, light and dark mean something else.
        const depth = new MeshDepthMaterial({ side: DoubleSide });
        depth.onBeforeCompile = s => {
            s.vertexShader = s.vertexShader
                .replace("void main() {", "varying vec2 onTable;void main() {")
                .replace(
                    "#include <project_vertex>",
                    `#include <project_vertex>
vec4 at=modelMatrix*vec4(transformed,1.);onTable=at.xz-at.y*vec2(${(SUN.x / SUN.y).toFixed(4)},${(SUN.z / SUN.y).toFixed(4)});`
                );
            s.fragmentShader = s.fragmentShader
                .replace("void main() {", "varying vec2 onTable;void main() {")
                .replace(
                    "#include <clipping_planes_fragment>",
                    "#include <clipping_planes_fragment>\nfloat r=length(onTable);if(r>3.3&&r<5.5)discard;"
                );
        };
        for (const m of [grid, fan]) {
            m.customDepthMaterial = depth;
            m.castShadow = true;
            m.frustumCulled = false;
        }
        spokes.add(fan);
        spokes.position.set(-13, 0, -11);
        gobo.add(grid, spokes);
        gobo.position.set((SUN.x / SUN.y) * H, H, (SUN.z / SUN.y) * H);
        root.add(gobo);
    };

    const guests = (material: ShaderMaterial) => {
        const p = new Painter(),
            hue = "#d8232a";
        // A balloon somebody let go of.
        p.blob(0, 0, 0, 0.5, 1.16, hue, 3);
        p.poly(
            [
                [-0.24, 0.2, 0.47],
                [-0.12, 0.12, 0.5],
                [-0.1, 0.36, 0.46],
                [-0.2, 0.42, 0.42]
            ],
            "#ffd9c8",
            { flat: true }
        );
        p.drum(0, -0.66, 0, 0.07, 0, 0.1, 5, [hue]);
        let x = 0;
        for (let i = 0; i < 8; i++) {
            const q = Math.sin(i * 0.9) * 0.07;
            p.bar([x, -0.64 - i * 0.22, 0], [q, -0.86 - i * 0.22, 0], 0.022, "#4a4038");
            x = q;
        }
        balloon = new Group();
        balloon.add(new Mesh(p.mesh(), material));
        balloon.visible = false;
        // A pigeon in two halves, folded in the vertex buffer of an instance by scaling: wings are their own instances.
        const bird = new Painter();
        bird.blob(0, 0, 0, 0.16, 0.62, "#8d949c", 1);
        bird.blob(0.17, 0.07, 0, 0.075, 1, "#5d7a72", 1);
        bird.poly(
            [
                [-0.12, 0.02, 0.08],
                [-0.38, 0, 0.09],
                [-0.38, 0, -0.09],
                [-0.12, 0.02, -0.08]
            ],
            "#6d747c"
        );
        bird.poly(
            [
                [0.24, 0.07, 0.015],
                [0.3, 0.05, 0],
                [0.24, 0.05, -0.015]
            ],
            "#d9a441"
        );
        const wing = new Painter();
        wing.poly(
            [
                [0.1, 0, 0],
                [-0.12, 0, 0],
                [-0.17, 0.02, 0.28],
                [-0.1, 0.03, 0.5],
                [0.05, 0.02, 0.3]
            ],
            "#aeb5ba",
            { thin: 0.6 }
        );
        wing.poly(
            [
                [-0.1, 0.004, 0.06],
                [-0.14, 0.02, 0.24],
                [-0.07, 0.02, 0.24],
                [-0.03, 0.004, 0.06]
            ],
            "#4c5359",
            { thin: 0.6 }
        );
        const flat = (g: BufferGeometry, k: number) => {
            g.setAttribute(
                "wing",
                new BufferAttribute(new Float32Array(g.getAttribute("position").count).fill(k), 1)
            );
            return g;
        };
        const feathers = material.clone();
        feathers.vertexShader = `attribute vec3 day,dusk;attribute float wing;uniform float k,t;uniform vec3 light;varying vec3 c,w;
void main(){c=mix(day*light,dusk,k);w=vec3(0.,0.,-50.);vec3 p=position;float a=wing*(.35+.95*sin(t*34.+float(gl_InstanceID)*1.7)),s=sin(a),o=cos(a);
p.yz=mat2(o,-s,s,o)*p.yz;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);}`;
        feathers.uniforms = { ...material.uniforms, t: { value: 0 } };
        const w = wing.mesh();
        birds = new InstancedMesh(
            merge([flat(bird.mesh(), 0), flat(w.clone(), 1), flat(w.scale(1, 1, -1), -1)]),
            feathers,
            9
        );
        birds.visible = false;
        birds.frustumCulled = false;
        // Arms for the people over there. Hidden below the sill until they see us.
        const arm = new Painter();
        arm.box(0, 0, 0, 0.12, 0.62, 0.1, "#2f6f86", "#2f6f86", { thin: 0.8 });
        arm.blob(0, 0.68, 0, 0.1, 1.1, "#dba97e", 1);
        // With a handkerchief, as is proper.
        for (const c of [-1, 1])
            arm.poly(
                [
                    [0, 0.7, 0.02 * c],
                    [0.3, 0.8, 0.02 * c],
                    [0.36, 1.08, 0.02 * c],
                    [0.06, 1.02, 0.02 * c]
                ],
                "#fffaf0",
                { thin: 1 }
            );
        const waving = material.clone();
        waving.uniforms = material.uniforms;
        waving.vertexShader = material.vertexShader.replace(
            "vec4(position",
            "instanceMatrix*vec4(position"
        );
        arms = new InstancedMesh(arm.mesh(), waving, 3);
        arms.frustumCulled = false;
        root.add(balloon, birds);
    };

    const place: Place = {
        root,
        look,
        view: { phone: 44, desk: 36 },
        dice: { die: "enamel", skin: "#b9a08c", felt: "#d8c9a0" },
        // Leather leaves brown rings in the paint, the die only presses it darker. Pale prints looked like broken glass.
        wear: { cup: [0.6, 0.3, 0.24], die: [0.42, 0.55, 0.5], stays: 0.9, dry: 8 },
        seats: [
            new InstancedMesh(
                lathe(
                    [
                        [0, 0],
                        [0.6, -0.01],
                        [0.66, -0.07],
                        [0.62, -0.16],
                        [0.2, -0.19],
                        [0.12, -0.3],
                        [0.1, -1.7],
                        [0.5, -1.88],
                        [0.52, -1.9]
                    ],
                    24
                ),
                new MeshStandardMaterial({ color: "#31544d", roughness: 0.5 }),
                MAX_PLAYERS
            )
        ],
        async build(whole) {
            // Every pause costs its few milliseconds even when nobody needs it. So only after real work.
            let last = performance.now();
            const breathe = async () => {
                    if (performance.now() - last < 8) return;
                    await whole.breathe();
                    last = performance.now();
                },
                site = Object.assign(Object.create(whole) as Site, { breathe }),
                { low } = site;
            // Fetched while the wood gets painted.
            const letters = fonts("400 40px 'Alfa Slab One'");
            look.environment = reflections(site, s => {
                const pane = (
                    c: string,
                    k: number,
                    w: number,
                    h: number,
                    x: number,
                    y: number,
                    z: number
                ) => {
                    const m = new Mesh(
                        new PlaneGeometry(w, h),
                        new MeshBasicMaterial({
                            color: new Color(c).multiplyScalar(k),
                            side: DoubleSide
                        })
                    );
                    m.position.set(x, y, z);
                    m.lookAt(0, 0, 0);
                    s.add(m);
                };
                s.background = new Color("#7a6a58");
                for (let i = -2; i <= 2; i++) pane("#bfe0e2", 2.4, 3, 5, i * 3.8, 3, -8);
                pane("#ffd08a", 9, 3, 4, -8, 6, -5);
                pane("#dce9e6", 1.6, 16, 12, 0, 10, 0);
                pane("#7a4a2c", 0.8, 20, 20, 0, -7, 0);
            });
            await breathe();
            // First what needs no letters, they are still on their way.
            out = await outside(low, breathe);
            await breathe();
            const { coat, brass } = await cabin(site, letters);
            await breathe();
            await table(site, brass);
            await breathe();
            iron(coat, low);
            stencil();
            await breathe();
            root.add(out.ground, out.sky);
            guests(out.material);
            // More cabins of the wheel. The next one stands at the platform with us. As we go up, they come down.
            for (const [at, x] of [
                [0.2, 0.35],
                [3.4, 3.7],
                [7.2, 3.9],
                [11.6, 0.2]
            ] as const) {
                const m = out.cabin();
                others.push({ m, at, x });
                root.add(m);
            }
            others[0]!.m.add(arms);

            sun.position.copy(SUN).multiplyScalar(30);
            sun.castShadow = true;
            sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
            Object.assign(sun.shadow.camera, {
                left: -11,
                right: 11,
                top: 10,
                bottom: -10,
                near: 4,
                far: 48
            });
            sun.shadow.radius = 5;
            sun.shadow.intensity = 0.72;
            sun.shadow.bias = -0.0008;
            sun.shadow.normalBias = 0.03;
            beam.position.set(-5, 15, -5);
            bounce.position.set(3, 4, 12);
            root.add(bounce, sun, sun.target, sky, beam, beam.target);
        },
        sync() {
            shown = -1;
            for (const s of [sway, jolt]) s.still();
        },
        on: {
            settled(e) {
                // The wheel takes up the slack.
                if (e.counted) jolt.kick(0.1 + e.die * 0.05, 0);
            },
            died() {
                jolt.kick(1.5, 0.6);
                ear.cue.push("jerk");
            },
            owed() {
                ear.cue.push("bell");
                start("pigeons");
            }
        },
        // Hidden in a shader, where the house does not find it.
        dispose: () => ink?.dispose(),
        sound(ac, to) {
            // Nobody heard those, and now it is too late for them.
            ear.cue.length = 0;
            return sound(ac, to, ear);
        },
        update(dt, t, m, site) {
            const { rig, stage } = site,
                pull = Math.max(1, 1.18 / Math.max(0.42, stage.camera.aspect)) ** 0.82;
            cam.copy(rig.home.pos).sub(rig.home.look).multiplyScalar(pull).add(rig.home.look);
            const quiet = calm ? 0 : 1,
                day = (0.42 + 0.58 * Math.min(1, m.power)) * (1 - m.dark),
                up = clamp(m.count, 0, 15.6) / 15;
            high = m.count;
            ear.high = up;

            // ---- swing: the cabin stands still for the dice, so the world does it ----
            const gust = quiet * (0.35 + m.heat * 1.5);
            sway.tx =
                Math.sin(t * 0.55) * 0.011 * gust + (noise(t * 0.5, 7) - 0.5) * 0.03 * gust * m.heat;
            sway.step(dt);
            jolt.step(dt);
            const lean = sway.x + jolt.x * 0.045 * quiet;

            // ---- the ground, by height ----
            const size = Math.exp(mix(0, Math.log(0.27), up)),
                horizon = mix(7.6, site.low ? 2.2 : 1.3, up ** 0.62),
                away = mix(13, 22, up),
                beta = Math.atan2(cam.y - horizon, cam.z - WALL),
                Rs = R * size,
                yc = horizon + ((-WALL - away) * Math.sin(beta) - Rs) / Math.cos(beta),
                g = out.ground;
            // Never through the floor.
            g.position.set(0, Math.min(yc + Rs, FLOOR - 0.35 - up * 2), -away);
            g.scale.setScalar(size);
            g.rotation.z = lean;
            // The near things slide away under the sill.
            out.roll.rotation.x = (up * 12) / R;
            hang(out.sky, lean * -8, horizon + 0.12, 3.4);
            out.sky.rotation.z = lean;
            drift += dt * quiet * (0.035 + m.heat * 0.14);
            out.clouds.position.x = ((drift + 10.5) % 21) - 10.5;
            turn += dt * quiet * 0.55 * (1 - m.dark);
            out.swings.rotation.y = turn;
            out.round.rotation.y = -turn * 0.6;

            // ---- the wheel turns half way round from bottom to top ----
            const angle = up * Math.PI * 0.94;
            wheel.rotation.z = angle + lean * 0.6;
            spokes.rotation.y = -angle * 0.9 + lean * 2;
            gobo.position.x =
                (SUN.x / SUN.y) * 9 +
                Math.sin(up * 3) * 1.6 +
                lean * 14 +
                quiet * Math.sin(t * 0.11) * 0.5;
            for (const o of others) {
                const y = 2.9 + (o.at - m.count) * 1.9;
                hang(o.m, o.x + lean * -6, y, 1.06, 0.62);
                o.m.visible = y > -2.5 && y < 9;
                o.m.rotation.z = lean * 1.6;
            }
            lamps.forEach((s, i) => {
                s.rotation.z =
                    lean * -7 + quiet * Math.sin(t * 1.7 + i * 1.3) * 0.03 * (0.5 + m.heat * 2);
                s.rotation.x = quiet * Math.sin(t * 1.3 + i * 2.1) * 0.04;
            });

            // ---- light ----
            const late = m.heat;
            out.material.uniforms["k"]!.value = m.dark;
            (out.material.uniforms["light"]!.value as Color)
                .setRGB(1 + late * 0.06, 1 - late * 0.05, 1 - late * 0.16)
                .multiplyScalar(0.55 + 0.45 * Math.min(1, m.power / 1) * (1 - m.focus * 0.42));
            sun.color.set("#ffd596").lerp(tint.set("#ff9f58"), late * 0.55);
            sun.intensity = 5.4 * day * day * (1 - m.focus * 0.72);
            sky.color.set("#cfe2ea").lerp(tint.set("#5d7fb4"), m.dark);
            sky.groundColor.set("#c08f62").lerp(tint.set("#5a3420"), m.dark);
            sky.intensity =
                mix(1.05, 0.8, m.dark) *
                mix(0.62, 1, Math.min(1, m.power + m.dark)) *
                (1 - m.focus * 0.62);
            beam.intensity = m.focus * 2700;
            beam.target.position.set(m.toward.x * 5.4, -0.4, m.toward.z * 5.4);
            // Only seen where the meadow ends, far below.
            look.background.set("#7f9640").lerp(tint.set("#0d1a1c"), m.dark);
            glass.opacity = 0.1 * day;
            flame.color.setRGB(mix(0.95, 3, m.dark), mix(0.8, 1.8, m.dark), mix(0.52, 0.65, m.dark));
            blind.emissiveIntensity = 0.42 * day + 0.3 * m.dark;
            bounce.intensity = 2.1 * day * (1 - m.focus * 0.5);

            // ---- count ----
            slots.value = m.count;
            const key = m.count + m.dark * 100;
            if (Math.abs(key - shown) > 0.002) {
                shown = key;
                for (let n = 0; n < 16; n++) {
                    const on = clamp(m.count - n + 1);
                    if (n > 9)
                        bulbHue.setRGB(mix(0.2, 1.7, on), mix(0.035, 0.1, on), mix(0.02, 0.04, on));
                    else bulbHue.setRGB(mix(0.34, 2.8, on), mix(0.27, 1.6, on), mix(0.17, 0.42, on));
                    bulbs.setColorAt(n, bulbHue);
                }
                bulbs.instanceColor!.needsUpdate = true;
            }

            // ---- something passes ----
            if (!rare && (next -= dt) < 0 && !m.dark) {
                next = 22 + r() * 26;
                const near = others.some(o => Math.abs(o.at - m.count) < 1.2);
                start(near && r() < 0.7 ? "wave" : r() < 0.5 ? "balloon" : "pigeons");
            }
            balloon.visible = rare?.what === "balloon";
            birds.visible = rare?.what === "pigeons";
            const waving = rare?.what === "wave" ? smooth(0, 0.6, rare.t) * smooth(6, 5.2, rare.t) : 0,
                A = new Matrix4();
            [-1.08, -0.36, 1.08].forEach((x, i) => {
                A.makeRotationZ(waving * quiet * Math.sin(t * 7 + i * 2) * 0.45);
                A.setPosition(x + 0.24, -0.85 + waving * 0.8, 0.8);
                arms.setMatrixAt(i, A);
            });
            arms.instanceMatrix.needsUpdate = true;
            if (rare) {
                const k = (rare.t += dt * (calm ? 0.5 : 1));
                if (rare.what === "balloon") {
                    // Between the name tags, where people see it.
                    const x = (rare.x < 0.5 ? -0.3 : 3.6) + Math.sin(k * 0.7) * 0.3 + k * 0.05;
                    hang(balloon, x, -1.5 + k * 0.85, 1.12, 0.95);
                    balloon.rotation.z = Math.sin(k * 1.3) * 0.12;
                    if (k > 11) rare = null;
                } else if (rare.what === "pigeons") {
                    (birds.material as ShaderMaterial).uniforms["t"]!.value = calm ? 0 : t;
                    for (let i = 0; i < 9; i++) {
                        const q = Math.max(0, k - i * 0.13),
                            side = i % 3 === 1 ? -1 : 1,
                            x = -side * 4.6 + side * q * (3 + (i % 4) * 0.5),
                            y = -1.2 + q * (1.5 + (i % 5) * 0.32) + Math.sin(q * 3 + i) * 0.12;
                        A.makeRotationZ(0.45 + Math.sin(q * 2 + i) * 0.15);
                        if (side < 0) A.premultiply(new Matrix4().makeRotationY(Math.PI));
                        A.scale(new Vector3().setScalar(1.35)).setPosition(
                            x,
                            y,
                            WALL - 0.7 - (i % 3) * 0.5
                        );
                        birds.setMatrixAt(i, A);
                    }
                    birds.instanceMatrix.needsUpdate = true;
                    if (k > 5) rare = null;
                } else if (k > 6) rare = null;
            }
        }
    };
    return place;
}
