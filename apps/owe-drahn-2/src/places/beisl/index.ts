/**
 * A Beisl on a good evening. One lamp hangs low, the rest of the light belongs to other people: the bar, the street,
 * and the tram. When somebody dies the light goes out and the 71 comes by. In Vienna that is the line to the big
 * cemetery, and "taking the 71" is what the dead do.
 */
import {
    BoxGeometry,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DoubleSide,
    Group,
    HemisphereLight,
    InstancedMesh,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    Object3D,
    PlaneGeometry,
    PointLight,
    ShaderMaterial,
    SphereGeometry,
    SpotLight,
    TorusGeometry,
    Vector2,
    type BufferGeometry
} from "three";
import { MAX_PLAYERS } from "../../game/engine.ts";
import type { View } from "../../stage/act.ts";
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
    planar,
    put,
    reflections,
    Slab,
    smooth,
    Swing,
    wood
} from "../kit.ts";
import type { Look, Mood, Place } from "../place.ts";
import { Outside } from "./glass.ts";
import { prints, street, wall, WALL, WIN } from "./prints.ts";
import { cat, chair, FLOOR, room } from "./room.ts";
import { beislSound, type Voices } from "./sound.ts";
import { FACE, HALF, MUG, top } from "./top.ts";

const LAMP = "#ffc27a",
    HANG = 13,
    /** Where the cat sits. Further right a button would sit on him. */ CAT = 4.45,
    /** Strokes that fit on the slate. */ TAB = 75;

/** The controls use the same typeface, so most of the time it is already there. Resolves when it really is. */
const letters = async () => {
    const faces = [FACE()(40), FACE(700)(40)],
        here = async () =>
            (await Promise.all(faces.map(f => document.fonts.load(f, "0123456789Aß")))).every(
                f => f.length
            );
    for (let i = 0; i < 60; i++) {
        if (await here().catch(() => false)) return true;
        // The page asks for it too: then it is on its way, and asking twice only makes it slower.
        if (i || document.querySelector('link[href*="Grenze+Gotisch"]'))
            await new Promise(r => setTimeout(r, 200));
        else await fonts("family=Grenze+Gotisch:wght@700;900", faces);
    }
    return false;
};

const HEAD: [number, number, number][] = [
    [0, 1.36, 0.1],
    [-0.66, 1.2, 0.12],
    [-0.62, 1.02, 0.16]
];

export default function beisl(): Place {
    const root = new Group(),
        out = new Outside(),
        look: Look = {
            background: new Color("#1c130a"),
            fog: { color: new Color("#2a1b0d"), near: 4, far: 46 },
            environment: null,
            environmentIntensity: 0.55,
            bloom: 0.5,
            bloomThreshold: 1.1,
            vignette: 0.42
        },
        spot = new SpotLight(LAMP, 0, 0, 0.6, 0.85, 1),
        bulb = new PointLight(LAMP, 0, 0, 1.6),
        pane = new PointLight("#8fc4bd", 0, 0, 1.6),
        sky = new HemisphereLight("#e2b987", "#4a2c14", 1),
        corner = new PointLight(LAMP, 0, 0, 1.6),
        lamp = new Group(),
        sill = new Group(),
        sitting = new Group(),
        standing = new Mesh(),
        arched = new Mesh(),
        swing = new Swing(4.2, 0.34),
        P = new Object3D(),
        voices: { now: Voices | null } = { now: null };
    let shade: ShaderMaterial,
        head: Mesh,
        eyes: Mesh<BufferGeometry, MeshStandardMaterial>,
        tail: Mesh,
        beer: Mesh<BufferGeometry, MeshStandardMaterial>,
        foam: Mesh,
        coals: MeshBasicMaterial,
        backs: InstancedMesh,
        tab: InstancedMesh,
        backsAt = -1,
        gone = false,
        /** 0 sits, 1 stands, 2 has seen a thirteen. */ mood = 0,
        hop = 0,
        strokes = 0,
        written = 0,
        full = 1,
        drunk = 1,
        froth = 1,
        next = 14,
        now = 0,
        hushed = -1;
    /** The tram: where its front is, how fast it goes, how bright it is. */
    const tram = { x: 40, v: 0, k: 0 };
    const go = (fast: boolean) => {
        tram.x = fast ? (calm ? 7 : 9.4) : 18;
        tram.v = fast ? (calm ? 5 : 14) : 6.4;
        tram.k = fast ? 0.8 : 0.66;
        voices.now?.tram(fast ? 0.7 : 2.2);
        next = now + 26 + Math.random() * 28;
    };
    const owing = (v: View) => v.players.reduce((n, p) => n + Math.max(0, 6 - p.lives), 0);
    const pour = () => {
        drunk = froth = 1;
    };

    const seats: InstancedMesh[] = [];

    return {
        root,
        look,
        view: { phone: 45, desk: 35 },
        dice: { die: "oak", skin: "#ffffff", felt: "#2f6b45" },
        wear: { cup: [0.27, 0.2, 0.17], die: [0.24, 0.18, 0.15], stays: 1, dry: 9 },
        seats,
        async build(site) {
            const { low } = site,
                loaded = letters();
            look.environment = reflections(site, s => {
                const box = (
                    c: string,
                    k: number,
                    w: number,
                    h: number,
                    x: number,
                    y: number,
                    z: number
                ) => {
                    const m = new Mesh(
                        new BoxGeometry(w, h, 0.2),
                        new MeshBasicMaterial({
                            color: new Color(c).multiplyScalar(k),
                            side: DoubleSide
                        })
                    );
                    m.position.set(x, y, z);
                    m.lookAt(0, 0, 0);
                    s.add(m);
                };
                s.background = new Color("#1b130a");
                box(LAMP, 8, 1.8, 1.8, 0, 7, -3);
                box("#6fa39c", 1.6, 4, 4, 5, 3, -9);
                box("#8a5a2a", 0.8, 9, 3, -6, 3, -9);
                box("#6a5a30", 0.35, 24, 9, 0, 3, 12);
                box("#4a2c15", 0.6, 24, 24, 0, -8, 0);
            });
            await site.breathe();
            const grain = new Slab(512, 512);
            wood(grain, {
                planks: 4,
                dark: "#4a2c17",
                mid: "#9a6736",
                light: "#cf9a5c",
                seed: 4,
                rings: 6,
                gap: 0.5
            });
            await site.breathe();
            const { map, normalMap, roughnessMap } = grain.bake(1.4, true);
            roughnessMap.dispose();
            const parts = room(low);
            await site.breathe();
            // A slow line does not hold up the game. The painter comes back when his letters have arrived.
            let late = true;
            await Promise.race([
                loaded.then(() => (late = false)),
                new Promise(r => setTimeout(r, 500))
            ]);
            const face = await top(site);
            await site.breathe();
            const sheet = prints();
            await site.breathe();

            const solid = (g: BufferGeometry, m: MeshStandardMaterial, cast = false) => {
                    const o = new Mesh(g, out.lit(m));
                    o.receiveShadow = true;
                    o.castShadow = cast;
                    root.add(o);
                    return o;
                },
                std = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]) =>
                    new MeshStandardMaterial(o),
                gloss = std({ vertexColors: true, roughness: 0.28 }),
                brass = std({ vertexColors: true, metalness: 1, roughness: 0.3, envMapIntensity: 1.7 });

            // ---- the table ----
            const slab = new Mesh(
                planar(new CircleGeometry(5.24, low ? 72 : 120).rotateX(-Math.PI / 2), HALF),
                out.ring(std({ ...face, normalScale: new Vector2(1.15, 1.15) }))
            );
            slab.receiveShadow = true;
            root.add(slab);
            const edge = lathe(
                [
                    [5.24, 0],
                    [5.32, -0.03],
                    [5.36, -0.1],
                    [5.36, -0.36],
                    [5.28, -0.44],
                    [4.7, -0.46],
                    [4.6, -0.95],
                    [4.5, -0.95]
                ],
                low ? 72 : 120
            );
            const u = edge.getAttribute("uv");
            for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 9, u.getY(i) * 0.35);
            const legs: BufferGeometry[] = [paint(edge, "#c99b68")];
            for (const [x, z] of [
                [3, 3],
                [-3, 3],
                [3, -3],
                [-3, -3]
            ] as const)
                legs.push(
                    put(paint(boxUv(new BoxGeometry(0.4, 2.3, 0.4), 2.4, x), "#7a5230"), x, -1.55, z)
                );
            solid(merge(legs), std({ map, normalMap, vertexColors: true, roughness: 0.6 }), true);

            // ---- the room ----
            const old = std({ map, normalMap, vertexColors: true, roughness: 0.52 });
            solid(parts.timber, old);
            solid(parts.gloss, gloss);
            solid(parts.metal, brass);
            solid(parts.wool, std({ vertexColors: true, roughness: 1, side: DoubleSide }));
            const paper = solid(parts.paper, std({ map: sheet, roughness: 0.75 }));
            solid(parts.walls, std({ map: wall(), roughness: 0.46 }));
            coals = new MeshBasicMaterial({ vertexColors: true });
            root.add(new Mesh(parts.ember, coals));
            const boards = new PlaneGeometry(30, 28).rotateX(-Math.PI / 2),
                b = boards.getAttribute("uv");
            for (let i = 0; i < b.count; i++) b.setXY(i, b.getY(i) * 5, b.getX(i) * 7);
            solid(
                boards.translate(0, FLOOR, 3),
                std({
                    map,
                    normalMap,
                    normalScale: new Vector2(0.5, 0.5),
                    color: "#8f7355",
                    roughness: 0.55
                })
            );
            await site.breathe();
            const window_ = out.window(street());
            root.add(window_);

            // ---- chairs ----
            const c = chair(!low),
                bent = out.lit(std({ vertexColors: true, roughness: 0.55 }));
            backs = new InstancedMesh(c.back, bent, MAX_PLAYERS);
            const sit = new InstancedMesh(c.seat, bent, MAX_PLAYERS);
            sit.receiveShadow = backs.receiveShadow = true;
            seats.push(sit, backs);

            // ---- the tab on the slate ----
            tab = new InstancedMesh(
                new PlaneGeometry(0.036, 0.2),
                std({ color: "#f4f0e2", roughness: 1, transparent: true, opacity: 0.92 }),
                TAB
            );
            tab.count = 0;
            tab.frustumCulled = false;
            root.add(tab);

            // ---- the cat ----
            const puss = cat(),
                fur = std({ vertexColors: true, roughness: 0.85 });
            sill.position.set(CAT, WIN.y0 + 0.02, WALL + 0.5);
            sill.scale.setScalar(1.12);
            head = new Mesh(puss.head, fur);
            head.position.set(0, 1.36, 0.1);
            eyes = new Mesh(
                puss.eyes,
                std({ vertexColors: true, roughness: 0.15, emissive: "#c9d23a", emissiveIntensity: 0 })
            );
            head.add(eyes);
            tail = new Mesh(puss.tail, fur);
            tail.position.set(0.42, 0.12, 0.1);
            sitting.add(new Mesh(puss.body, fur), tail);
            standing.geometry = puss.stand;
            arched.geometry = puss.arch;
            standing.material = arched.material = fur;
            sill.add(sitting, standing, arched, head);
            root.add(sill);

            // ---- the beer ----
            const mug = new Group();
            mug.position.set(MUG.x, 0, MUG.z);
            const wallOf = lathe(
                [
                    [0.02, 0.03],
                    [0.36, 0.03],
                    [0.4, 0.1],
                    [0.42, 0.7],
                    [0.415, 1.12],
                    [0.385, 1.14],
                    [0.37, 1.1]
                ],
                48
            );
            // Pressed windows all round, as thick as the glass is honest.
            const g = wallOf.getAttribute("position");
            for (let i = 0; i < g.count; i++) {
                const a = Math.atan2(g.getZ(i), g.getX(i)),
                    y = g.getY(i),
                    k =
                        1 -
                        0.07 *
                            Math.abs(Math.cos(a * 4)) ** 3 *
                            smooth(0.08, 0.2, y) *
                            smooth(1, 0.8, y);
                g.setX(i, g.getX(i) * k);
                g.setZ(i, g.getZ(i) * k);
            }
            wallOf.computeVertexNormals();
            const cup = new Mesh(
                merge([
                    wallOf,
                    put(
                        new TorusGeometry(0.29, 0.066, 10, 22, Math.PI * 1.1),
                        -0.4,
                        0.6,
                        0.1,
                        0,
                        0.25,
                        Math.PI * 0.45
                    )
                ]),
                std({
                    color: "#e9f2e4",
                    roughness: 0.04,
                    transparent: true,
                    opacity: 0.4,
                    envMapIntensity: 3.2,
                    depthWrite: false
                })
            );
            const gold = cyl(0.355, 0.33, 1, 48).translate(0, 0.5, 0),
                gp = gold.getAttribute("position"),
                gc = paint(gold, "#ffffff").getAttribute("color");
            for (let i = 0; i < gp.count; i++) {
                // The panes of the glass, seen through beer.
                const pane = Math.abs(Math.cos(Math.atan2(gp.getZ(i), gp.getX(i)) * 4)) ** 0.6,
                    k = (0.45 + gp.getY(i) * 0.75) * (0.5 + 0.5 * pane);
                gc.setXYZ(i, k, k * 0.95, k * 0.8);
            }
            beer = new Mesh(
                gold,
                std({
                    vertexColors: true,
                    color: "#e8930f",
                    emissive: "#e07a06",
                    emissiveIntensity: 0.4,
                    roughness: 0.12
                })
            );
            // Beer is brightest where you look through the middle, and nearly brown at the sides.
            beer.material.onBeforeCompile = s => {
                s.fragmentShader = s.fragmentShader.replace(
                    "#include <emissivemap_fragment>",
                    `float thin=pow(abs(dot(normal,normalize(vViewPosition))),1.6);
totalEmissiveRadiance*=mix(vec3(.42,.2,.05),vec3(1.25,1.25,1.6),thin)*vColor.g;`
                );
            };
            beer.position.y = 0.07;
            beer.castShadow = true;
            const dome = lathe(
                    [
                        [0.36, 0],
                        [0.375, 0.09],
                        [0.365, 0.17],
                        [0.33, 0.23],
                        [0.28, 0.265],
                        [0.21, 0.29],
                        [0.14, 0.302],
                        [0.07, 0.308],
                        [0, 0.31]
                    ],
                    30
                ),
                dp = dome.getAttribute("position");
            for (let i = 0; i < dp.count; i++) {
                const x = dp.getX(i),
                    z = dp.getZ(i),
                    y = dp.getY(i);
                if (y > 0.12)
                    dp.setY(
                        i,
                        y +
                            (noise(x * 5 + 20, z * 5 + 20) - 0.5) * 0.1 +
                            (noise(x * 14, z * 14 + 9) - 0.5) * 0.03
                    );
            }
            dome.computeVertexNormals();
            foam = new Mesh(dome, std({ color: "#fff3dc", roughness: 0.9 }));
            mug.add(beer, foam, cup);
            root.add(mug);

            // ---- the lamp ----
            shade = new ShaderMaterial({
                side: DoubleSide,
                uniforms: { k: { value: 1 }, warm: { value: 0 } },
                vertexShader: `varying vec3 n,e;varying float y;void main(){y=position.y;vec4 m=modelViewMatrix*vec4(position,1.);e=normalize(-m.xyz);n=normalize(normalMatrix*normal);gl_Position=projectionMatrix*m;}`,
                fragmentShader: `varying vec3 n,e;varying float y;uniform float k,warm;
void main(){float f=abs(dot(normalize(n),normalize(e)));
float up=smoothstep(-.05,.62,y);
float g=mix(.2,.8,up*up)*(.62+.38*f)*(.97+.03*sin(y*40.));
vec3 c=mix(vec3(1.,.5,.17),vec3(1.,.8,.5),clamp(up-warm*.3,0.,1.));
gl_FragColor=vec4(c*g*k+vec3(.04,.034,.025),1.);}`
            });
            const hood = new Mesh(
                lathe(
                    [
                        [1.18, 0],
                        [1.17, 0.07],
                        [1.06, 0.26],
                        [0.74, 0.52],
                        [0.4, 0.72],
                        [0.3, 0.86]
                    ],
                    40
                ),
                shade
            );
            const fit = new Mesh(
                merge([
                    put(new TorusGeometry(1.18, 0.05, 8, 48), 0, 0, 0, Math.PI / 2, 0, 0, "#c4923f"),
                    put(cyl(0.2, 0.36, 0.2, 20), 0, 0.92, 0, 0, 0, 0, "#c4923f"),
                    put(cyl(0.12, 0.17, 0.34, 16), 0, 1.16, 0, 0, 0, 0, "#c4923f"),
                    put(new SphereGeometry(0.13, 12, 8), 0, 1.36, 0, 0, 0, 0, "#c4923f"),
                    put(
                        new CylinderGeometry(0.035, 0.035, HANG, 6),
                        0,
                        1.36 + HANG / 2,
                        0,
                        0,
                        0,
                        0,
                        "#6a4420"
                    )
                ]),
                brass
            );
            hood.position.y = fit.position.y = -HANG;
            lamp.add(hood, fit);
            root.add(lamp);

            spot.castShadow = true;
            spot.shadow.mapSize.setScalar(low ? 1024 : 2048);
            spot.shadow.camera.near = 2;
            spot.shadow.camera.far = 18;
            spot.shadow.bias = -0.0006;
            spot.shadow.normalBias = 0.03;
            spot.shadow.radius = 5;
            pane.position.set(4.2, 3.9, -7.4);
            root.add(spot, spot.target, bulb, pane, sky);
            if (late)
                void loaded.then(async ok => {
                    if (!ok || gone) return;
                    const again = await top(site),
                        old = [slab.material.map, slab.material.normalMap, slab.material.roughnessMap];
                    Object.assign(slab.material, again);
                    old.push(paper.material.map, window_.material.uniforms["map"]!.value);
                    paper.material.map = prints();
                    window_.material.uniforms["map"]!.value = street();
                    for (const t of [...old, ...(gone ? Object.values(again) : [])]) t?.dispose();
                });
            // Computers see the far corner, so somebody left the light on there.
            corner.position.set(12.6, 3.4, -4.6);
            if (!low) root.add(corner);
        },
        dispose: () => void (gone = true),
        sync(v) {
            strokes = written = Math.min(TAB, owing(v));
            swing.still();
            tram.x = 40;
            tram.v = tram.k = 0;
        },
        on: {
            owed(_, ctx) {
                // The lamp goes round once with the count, and the landlord writes it down.
                if (!calm) swing.kick(0.26, 0);
                if (!calm) setTimeout(() => swing.kick(0, 0.22), 240);
                strokes = Math.min(TAB, owing(ctx.view()));
                voices.now?.chalk();
            },
            died() {
                go(true);
            },
            rolled() {
                drunk = Math.max(0.66, drunk - 0.04);
                if (!calm) swing.kick((Math.random() - 0.5) * 0.05, 0.03);
            },
            over: pour,
            started: pour
        },
        update(dt, t, m: Mood, site) {
            now = t;
            const wide = site.stage.camera.aspect > 1,
                close = smooth(1, 3, site.rig.pos.distanceTo(site.rig.home.pos)),
                p = m.power,
                lit = clamp(p, 0, 1.2);
            out.count.value.set(m.count, p, t);

            // ---- the tram ----
            if (t > next && m.heat < 0.2 && !m.dark) go(false);
            if (tram.v) {
                tram.x -= tram.v * dt;
                if (tram.x < -19) tram.v = 0;
            }
            const near = tram.v ? smooth(17, 10, tram.x) * smooth(-19, -9, tram.x) : 0,
                bright = near * tram.k * (calm ? 0.25 : 1);
            out.tram.value.set(tram.v ? tram.x : 40, bright * 1.5, t, 0.08 + 0.16 * m.dark);
            pane.color.set(bright > 0.05 ? "#ffcf8a" : "#8fc4bd");
            pane.intensity = 7 + bright * 20;

            // ---- light ----
            if (!calm) {
                // Every tram shakes the house a little. Every bad number does too.
                swing.tx = Math.sin(t * 0.7) * 0.008 + bright * Math.sin(t * 9) * 0.01;
                swing.tz = Math.cos(t * 0.53) * 0.007 + m.heat * Math.sin(t * 2.3) * 0.02;
                swing.step(dt);
            }
            lamp.position.set(0, HANG + (wide ? 4.7 : 5.1) + close * 5, wide ? -3.7 : -3.1);
            lamp.rotation.set(swing.z, 0, swing.x);
            const sx = Math.sin(swing.x) * HANG,
                sz = -Math.sin(swing.z) * HANG,
                f = m.focus;
            spot.position.set(sx * 0.8, 10.6, -0.7 + sz * 0.8);
            spot.target.position.set(
                sx * 1.7 + m.toward.x * 4.4 * f,
                0,
                0.35 + sz * 1.7 + m.toward.z * 4.4 * f
            );
            spot.angle = mix(0.6, 0.42, f * 0.7) - m.heat * 0.05;
            spot.intensity = 80 * p * (1 + f * 0.25);
            bulb.position.set(sx, 5.2, -4.4 + sz);
            // When it gets serious the room steps back and only the table is left.
            const roomy = 1 - m.heat * 0.45;
            bulb.intensity = 58 * p * roomy;
            sky.intensity = mix(0.1, 0.95 * roomy, smooth(0, 0.8, lit));
            corner.intensity = 26 * clamp(p * 1.2, 0.35, 1) * roomy;
            shade.uniforms["k"]!.value = lit;
            shade.uniforms["warm"]!.value = m.heat;
            out.power.value = lit;
            out.beer.value = lit * drunk;
            coals.color.setScalar(1.3 + 0.35 * noise(t * 1.7, 4));

            // ---- the beer ----
            full += (drunk - full) * Math.min(1, dt * 2.5);
            froth = Math.max(0.16, froth - dt / 95);
            const shiver = calm ? 0 : m.heat * 0.03 * Math.sin(t * 21);
            beer.scale.y = full - 0.1 * froth;
            beer.rotation.z = 0;
            beer.material.emissiveIntensity = 0.7 * lit + bright * 0.12;
            foam.position.y = 0.07 + beer.scale.y - 0.02;
            foam.scale.set(1 - (1 - full) * 0.03, 0.25 + froth * 0.95, 1);
            foam.rotation.set(shiver, 0, -shiver * 0.7);

            // ---- the cat ----
            const onTram = tram.v && tram.x < 13 && tram.x > -8 && !m.dark,
                yaw = onTram
                    ? tram.x > 5
                        ? 1.9
                        : -1.9
                    : Math.atan2(m.toward.x * 5 - CAT, m.toward.z * 5 + 9.3) +
                      Math.sin(t * 0.31) * 0.12 * (1 - m.heat),
                kh = Math.min(1, dt * 3.2);
            head.rotation.y += (yaw - head.rotation.y) * kh;
            head.rotation.x += ((onTram ? -0.1 : 0.3) - head.rotation.x) * kh;
            // Up at ten, twice his size at thirteen. It says so before anybody has read the number.
            const pose = m.dark > 0.3 || m.count < 9.6 ? 0 : m.count < 12.6 ? 1 : 2;
            if (pose !== mood) {
                mood = pose;
                hop = calm ? 0 : 1;
            }
            hop = Math.max(0, hop - dt * 3.2);
            sitting.visible = mood === 0;
            standing.visible = mood === 1;
            arched.visible = mood === 2;
            head.position.set(...HEAD[mood]!);
            const jump = Math.sin(hop * Math.PI);
            sill.position.y = WIN.y0 + 0.02 + jump * 0.22;
            sill.scale.set(1.12 - jump * 0.1, 1.12 + jump * 0.14, 1.12);
            sill.position.x += (CAT - (mood ? 0.5 : 0) - sill.position.x) * Math.min(1, dt * 9);
            arched.position.x = mood === 2 && !calm ? Math.sin(t * 34) * 0.012 : 0;
            // Blinks slowly. In the dark there is nothing left of him but this.
            const lid = calm || t % 6.3 > 0.22 ? 1 : 0.12;
            eyes.scale.set(1, lid, 1);
            eyes.position.y = 0.07 * (1 - lid);
            eyes.material.emissiveIntensity = 0.05 + (1 - smooth(0, 0.5, lit)) * 2.4;
            tail.rotation.z = calm ? 0 : Math.sin(t * (1.1 + m.heat * 2.2)) * 0.16 * (1 + m.heat);

            // ---- the tab ----
            if (written !== strokes || tab.count !== Math.ceil(written)) {
                written = written > strokes ? strokes : Math.min(strokes, written + dt * 3.4);
                tab.count = Math.ceil(written);
                for (let i = 0; i < tab.count; i++) {
                    const five = i % 5 === 4,
                        block = Math.floor(i / 5),
                        k = clamp(written - i),
                        X = -0.72 + (block % 5) * 0.32 + (five ? 0.085 : (i % 5) * 0.057),
                        Y = -0.62 - Math.floor(block / 5) * 0.26;
                    P.position.set(-2.25 + X, 3.72 + Y + (1 - k) * 0.1, WALL + 0.14);
                    P.rotation.set(0, 0, five ? -1.05 : (noise(i * 3.7, 2) - 0.5) * 0.24);
                    P.scale.set(1, Math.max(0.02, k) * (five ? 1.35 : 1), 1);
                    P.updateMatrix();
                    tab.setMatrixAt(i, P.matrix);
                }
                tab.instanceMatrix.needsUpdate = true;
            }
            // Nobody looks at the back of their own chair: it would stand in front of the picture.
            if (backs.instanceMatrix.version !== backsAt) {
                const a = backs.instanceMatrix.array;
                for (let i = 0; i < MAX_PLAYERS; i++)
                    if (a[i * 16 + 14]! > 5) a.fill(0, i * 16, i * 16 + 15);
                backs.instanceMatrix.needsUpdate = true;
                backsAt = backs.instanceMatrix.version;
            }
            const quiet = Math.round(Math.max(m.heat, m.dark) * 10) / 10;
            if (voices.now && quiet !== hushed) voices.now.hush((hushed = quiet));
        },
        sound: (ac, to) =>
            beislSound(ac, to, v => {
                voices.now = v;
                hushed = -1;
            })
    };
}
