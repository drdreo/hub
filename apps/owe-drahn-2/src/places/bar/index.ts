/**
 * "Bar": one circuit feeds everything here. The table takes its light from the wall: the higher the count, the more
 * panes of onyx glow in the table and the weaker the wall gets. Turn it down and the wall gets everything back.
 * Over 15 the fuse goes. Then only the filaments glow, and the barkeeper lifts a glass.
 */
import {
    BoxGeometry,
    CircleGeometry,
    Color,
    Group,
    HemisphereLight,
    InstancedMesh,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    PointLight,
    SpotLight,
    Vector3,
    type BufferGeometry,
    type IUniform,
    type Material
} from "three";
import { MAX_PLAYERS } from "../../game/engine.ts";
import {
    calm,
    clamp,
    merge,
    mix,
    noise,
    paint,
    picture,
    planar,
    put,
    reflections,
    smooth
} from "../kit.ts";
import type { Look, Mood, Place, Site } from "../place.ts";
import { RING } from "../ring.ts";
import {
    bottleMaterial,
    bottles,
    clear,
    coupe,
    ice,
    martini,
    napkin,
    tumbler,
    whisky
} from "./glass.ts";
import { Keeper, sheet, sheets, WALL, wallMaterial } from "./keeper.ts";
import * as room from "./room.ts";
import { band, type Band } from "./sound.ts";
import { bake, FLOOR, HALF, plan, SHEET, TOP_COLOUR, TOP_GLOSS, VENEER, type Baked } from "./stone.ts";

const HONEY = new Color("#ffb45a");

export default function bar(): Place {
    const root = new Group(),
        look: Look = {
            background: new Color("#060504"),
            fog: { color: new Color("#070504"), near: 12, far: 34 },
            environment: null,
            environmentIntensity: 0.8,
            bloom: 0.5,
            bloomThreshold: 1.1,
            vignette: 0.42
        },
        baked: Baked[] = [],
        spot = new SpotLight("#fff0da", 0, 0, 0.62, 0.75, 2),
        sky = new HemisphereLight("#cfd6cf", "#3a1c0a", 0.4),
        wash = new PointLight("#ffab52", 0, 13, 1.6),
        /** Every pane of the table has a lamp of its own. */ lamps = new Float32Array(16),
        table: Record<string, IUniform> = {
            lamps: { value: lamps },
            ember: { value: 0 },
            to: { value: [0, 0] }
        },
        ground: Record<string, IUniform> = { band: { value: 1 } },
        trays = [new Group(), new Group()],
        P = new Vector3();
    let wall: ReturnType<typeof wallMaterial>,
        bar_: ReturnType<typeof bottleMaterial>,
        dim: MeshBasicMaterial,
        keeper: Keeper,
        cubes: Mesh[] = [],
        surge = 0,
        wave = 99,
        crowd = "",
        clink = 6,
        playing: Band | null = null;

    const keep = (b: Baked) => {
        baked.push(b);
        return b.texture;
    };
    const add = (g: BufferGeometry, m: Material, shadow = false, to: Group = root) => {
        const x = new Mesh(g, m);
        x.castShadow = shadow;
        x.receiveShadow = true;
        to.add(x);
        return x;
    };

    async function build(site: Site) {
        const { low } = site,
            r = site.stage.renderer,
            px = low ? 1024 : 2048;
        // What brass and glass have to look at: a coffered ceiling of pale marble with a lamp in every field.
        look.environment = reflections(site, s => {
            const all: BufferGeometry[] = [],
                b = (
                    c: string,
                    k: number,
                    w: number,
                    h: number,
                    d: number,
                    x: number,
                    y: number,
                    z: number
                ) => {
                    const g = paint(new BoxGeometry(w, h, d).translate(x, y, z), c),
                        a = g.getAttribute("color");
                    for (let i = 0; i < a.count; i++)
                        a.setXYZ(i, a.getX(i) * k, a.getY(i) * k, a.getZ(i) * k);
                    all.push(g);
                };
            s.background = new Color("#050403");
            for (let i = -3; i <= 3; i++)
                for (let j = -3; j <= 3; j++) {
                    b("#e9e6da", 0.55, 2.7, 0.1, 2.7, i * 3.4, 8, j * 3.4);
                    b("#fff1d6", 9, 0.8, 0.1, 0.8, i * 3.4, 7.9, j * 3.4);
                }
            for (const z of [-11, 11]) b("#ffa445", 2.2, 24, 2.2, 0.1, 0, 0.4, z);
            for (const x of [-13, 13]) b("#ffa445", 1.4, 0.1, 2.2, 22, x, 0.4, 0);
            b("#2a120a", 0.5, 26, 0.1, 26, 0, -5, 0);
            s.add(new Mesh(merge(all), new MeshBasicMaterial({ vertexColors: true })));
        });
        await site.breathe();
        const map = plan(px);
        await site.breathe();
        const u = { plan: { value: map } },
            top = keep(bake(r, px, px, TOP_COLOUR, { uniforms: u }));
        await site.breathe();
        const gloss = keep(bake(r, px / 2, px / 2, TOP_GLOSS, { uniforms: u, colour: false }));
        map.dispose();
        await site.breathe();
        const stone = keep(bake(r, 512, 384, SHEET, { wrap: "mirror" }));
        await site.breathe();
        const wood = keep(bake(r, 512, 512, VENEER, { wrap: "repeat" }));
        await site.breathe();
        const tiles = keep(bake(r, 1024, 1024, FLOOR, { wrap: "repeat" }));
        await site.breathe();

        const mahogany = new MeshStandardMaterial({ map: wood, roughness: 0.2, vertexColors: true }),
            brass = new MeshStandardMaterial({ color: "#c99b52", metalness: 1, roughness: 0.24 }),
            leather = new MeshStandardMaterial({
                color: "#1d4630",
                roughness: 0.4,
                vertexColors: true
            }),
            black = new MeshStandardMaterial({ color: "#0a0b0b", roughness: 0.12 });

        // ---- the table ----
        const face = new MeshStandardMaterial({
            map: top,
            roughnessMap: gloss,
            metalnessMap: gloss,
            metalness: 1
        });
        face.onBeforeCompile = s => {
            Object.assign(s.uniforms, table);
            s.vertexShader = `varying vec2 vAt;\n${s.vertexShader}`.replace(
                "#include <begin_vertex>",
                "#include <begin_vertex>\nvAt=position.xz;"
            );
            s.fragmentShader =
                `varying vec2 vAt;uniform float lamps[16];uniform float ember;uniform vec2 to;
${s.fragmentShader}`
                    .replace(
                        "#include <map_fragment>",
                        `#include <map_fragment>
float clearK=diffuseColor.a,rr=length(vAt),sl=mod(atan(vAt.y,vAt.x)-${(RING.from - RING.step / 2).toFixed(6)},6.2831853)/${RING.step.toFixed(6)};
int id=int(floor(sl));bool lit=sl<16.;float bad=sl>=10.?1.:0.;
float L=lit?lamps[id]:0.,fx=fract(sl)-.5;
vec3 pane=diffuseColor.rgb;
// Without a lamp behind it onyx is a dark, dull stone.
diffuseColor.rgb*=mix(1.,.13,clearK);`
                    )
                    .replace(
                        "#include <emissivemap_fragment>",
                        `float mid=(${(4.02 + RING.out).toFixed(2)}-.5*floor(sl)/15.)*.5,dr=rr-mid,far=dr*dr*3.2+fx*fx*3.4;
vec3 warm=mix(mix(vec3(1.,.2,.04),vec3(1.,.76,.47),smoothstep(.1,.8,L)),vec3(1.,.40,.20),bad);
vec3 glow=pow(pane,vec3(1.+.7*(1.-min(1.,L))))*warm*L*(1.05+1.25*exp(-far*1.6));
// The wire in the lamp takes a while to go cold.
glow+=pane*vec3(1.,.05,.015)*ember*(exp(-pow(dr/.1,2.)-pow(fx/.26,2.))*7.+.35)*(lit?step(.01,L+ember*lamps[id]*0.+.02):0.);
totalEmissiveRadiance+=glow*clearK;
// What falls out of the panes on the stone next to them.
if(rr<4.1&&lit){float g=clamp(sl-.5,0.,15.),i0=floor(g),w=g-i0;
float near=mix(lamps[int(i0)],lamps[int(min(15.,i0+1.))],smoothstep(0.,1.,w));
float inner=4.02-.5*floor(sl)/15.;
totalEmissiveRadiance+=(1.-clearK)*mix(vec3(.10,.045,.012),vec3(.11,.018,.008),smoothstep(9.,10.,g))*near*exp(-max(0.,inner-rr)*2.6);}`
                    )
                    .replace(
                        "#include <opaque_fragment>",
                        `// A number of sheet metal in front of a lamp is a black number.
float brassK=metalnessFactor*step(${(RING.out - 1.4).toFixed(2)},rr);
outgoingLight*=1.-.97*brassK*smoothstep(.12,.6,L)*smoothstep(.035,.06,.5-abs(fx))*smoothstep(.05,.09,${RING.out.toFixed(2)}-rr)*smoothstep(.05,.09,rr-(4.02-.5*floor(sl)/15.));
#include <opaque_fragment>`
                    );
        };
        const plate = planar(
                new CircleGeometry(room.CORNER, 8, Math.PI / 8).rotateX(-Math.PI / 2),
                HALF
            ),
            bodyWood = room.tableWood(),
            bodyBrass = room.tableBrass();
        add(plate, face);
        add(bodyWood, mahogany, true);

        // ---- the room ----
        const tilesM = new MeshStandardMaterial({ map: tiles, color: "#8f8f8c", roughness: 0.16 });
        tilesM.onBeforeCompile = s => {
            Object.assign(s.uniforms, ground);
            s.vertexShader = `varying vec3 vW;\n${s.vertexShader}`.replace(
                "#include <begin_vertex>",
                "#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;"
            );
            // Polished marble shows the lit wall upside down. No second picture needed: the wall is a straight line.
            s.fragmentShader = `varying vec3 vW;uniform float band;\n${s.fragmentShader}`.replace(
                "#include <emissivemap_fragment>",
                `vec3 ray=reflect(normalize(vW-cameraPosition),vec3(0.,1.,0.));
float go=(${WALL.z.toFixed(1)}-vW.z)/min(-.01,ray.z);vec3 hit=vW+ray*go;
float pane=smoothstep(.05,.02,abs(mod(hit.x+${(WALL.bay / 2).toFixed(2)},${WALL.bay.toFixed(1)})-${(WALL.bay / 2).toFixed(2)})-1.68);
float b=smoothstep(${(WALL.low - 0.25).toFixed(2)},${(WALL.low + 0.3).toFixed(2)},hit.y)*smoothstep(${(WALL.high + 0.35).toFixed(2)},${(WALL.high - 0.4).toFixed(2)},hit.y);
if(vW.z>${WALL.z.toFixed(1)})totalEmissiveRadiance+=vec3(.42,.19,.055)*band*b*pane*(.35+diffuseColor.r*.6)*exp(-go*.05);`
            );
        };
        const ground_ = new PlaneGeometry(60, 60).rotateX(-Math.PI / 2),
            guv = ground_.getAttribute("uv"),
            gp = ground_.getAttribute("position");
        for (let i = 0; i < guv.count; i++) {
            const x = gp.getX(i),
                z = gp.getZ(i),
                k = Math.SQRT1_2 / (1.36 * 8);
            guv.setXY(i, (x + z) * k, (x - z) * k);
        }
        ground_.translate(0, room.FLOOR_Y, -8);
        add(ground_, tilesM);
        add(merge([room.panelling(), room.sideTables("wood")]), mahogany);
        add(merge([bodyBrass, room.panelBrass(), room.sideTables("brass")]), brass, true);
        add(room.ledge(), black);
        add(room.benches(), leather);
        await site.breathe();

        wall = wallMaterial(stone);
        keeper = new Keeper(wall);
        keeper.heard = what => playing?.hear(what);
        const back = sheet(-17.1, 17.1, true).translate(0, 0, WALL.z),
            sides = [-1, 1].map(s =>
                sheet(-9.6, 14.4, false, 0.55)
                    .rotateY(-s * Math.PI * 0.5)
                    .translate(s * 14.05, 0, 2.4 * 0)
            ),
            // In the mirror: the wall behind the player.
            far = sheet(-17.1, 17.1, false, 0.3).translate(0, 0, WALL.z * 2 - 11);
        add(sheets([back, ...sides, far]), wall);
        bar_ = bottleMaterial();
        add(bottles(), bar_);
        dim = new MeshBasicMaterial({ map: stone, color: "#ffffff" });
        add(merge([room.lanterns(), room.sideTables("glow")]), dim);

        // ---- the same again, behind the mirror ----
        const twin = new Group();
        twin.scale.z = -1;
        twin.position.z = WALL.z * 2;
        root.add(twin);
        add(plate, face, false, twin);
        add(bodyWood, mahogany, false, twin);
        const pane = new Mesh(
            new PlaneGeometry(36, room.MIRROR.high - room.MIRROR.low).translate(
                0,
                (room.MIRROR.high + room.MIRROR.low) / 2,
                WALL.z + 0.02
            ),
            // Nobody can see the blind spots on a phone, and it is one picture less.
            low
                ? new MeshBasicMaterial({
                      color: "#0a0908",
                      opacity: 0.42,
                      transparent: true,
                      depthWrite: false
                  })
                : new MeshBasicMaterial({ map: foxing(), transparent: true, depthWrite: false })
        );
        root.add(pane);

        // ---- chairs ----
        const cl = room.chairLeather(),
            cf = room.chairFrame(),
            chairs = [
                new InstancedMesh(cl, leather, MAX_PLAYERS),
                new InstancedMesh(cf, brass, MAX_PLAYERS)
            ];
        for (const c of chairs) c.castShadow = c.receiveShadow = true;
        place.seats = chairs;
        if (!low) {
            // The mirror shows the chairs. It does not show who sits on them.
            const again = new InstancedMesh(cl, leather, MAX_PLAYERS);
            again.scale.z = -1;
            again.position.z = WALL.z * 2;
            place.seats.push(again);
        }

        // ---- drinks ----
        const glass = clear(),
            stuff = new MeshStandardMaterial({
                vertexColors: true,
                roughness: 0.3,
                envMapIntensity: 0.8
            }),
            frost = new MeshStandardMaterial({
                color: "#fff3df",
                roughness: 0.12,
                transparent: true,
                opacity: 0.42,
                envMapIntensity: 1.6
            });
        for (const [i, t] of trays.entries()) {
            const a = ((i ? 45 : 135) / 180) * Math.PI;
            t.position.set(Math.cos(a) * 5.49, -0.1, Math.sin(a) * 5.49);
            t.rotation.y = Math.PI / 2 - a;
            add(room.trayWood(), black, true, t);
            add(room.trayBrass(), brass, false, t);
            root.add(t);
        }
        const [a, b] = trays as [Group, Group];
        add(coupe().translate(0.42, 0, 0), glass, false, a).renderOrder = 4;
        add(
            merge([
                ...martini().map(g => g.translate(0.42, 0, 0)),
                put(napkin(), -0.42, 0.12, 0, 0, 0.5, 0)
            ]),
            stuff,
            true,
            a
        );
        add(whisky().translate(-0.42, 0, 0), stuff, true, b);
        const t8 = tumbler().toNonIndexed();
        t8.computeVertexNormals();
        add(t8.translate(-0.42, 0, 0), glass, false, b).renderOrder = 4;
        const cube = ice();
        cubes = [0, 1].map(() => {
            const m = add(cube, frost, false, b);
            m.renderOrder = 3;
            return m;
        });

        // ---- light ----
        spot.position.set(-1.2, 13, 2.5);
        spot.castShadow = true;
        spot.shadow.mapSize.setScalar(low ? 1024 : 2048);
        spot.shadow.bias = -0.0006;
        spot.shadow.radius = 5;
        spot.shadow.camera.near = 6;
        spot.shadow.camera.far = 20;
        wash.position.set(0, -0.5, WALL.z + 1.7);
        root.add(spot, spot.target, sky, wash);
    }

    const place: Place = {
        root,
        look,
        view: { phone: 46, desk: 35 },
        dice: { die: "bone", skin: "#6d6a62", felt: "#8a5a22" },
        build,
        update(dt: number, t: number, m: Mood, site: Site) {
            keeper.step(dt, t);
            const { power, dark, heat } = m;
            playing?.power(1 - dark);
            // ---- the table ----
            for (let i = 0; i < 16; i++) {
                const bad = i > 9,
                    on = i ? clamp(m.count - i + 1) : 1,
                    now = 1 - clamp(Math.abs(m.count - i)),
                    nerve = calm
                        ? 1
                        : 1 - heat * (bad ? 0.3 : 0.12) * smooth(0.45, 0.8, noise(t * 5 + i * 9, i)),
                    // The panes in front of the winner light up, and the light keeps running towards them.
                    way = Math.cos(RING.at(i)) * m.toward.x + Math.sin(RING.at(i)) * m.toward.z,
                    run = calm ? 0.8 : 0.62 + 0.38 * Math.sin(t * 5 + way * 7),
                    goal = mix(
                        on * (0.74 + now * 0.4) * nerve,
                        smooth(-0.1, 0.95, way) * run * 1.25,
                        m.focus
                    ),
                    // Lamps come on quickly and go out slowly.
                    k = 1 - Math.exp(-dt * (goal > lamps[i]! / Math.max(0.05, power) ? 16 : 5));
                lamps[i] = mix(lamps[i]!, goal * Math.min(1, power), k);
            }
            table["ember"]!.value = dark;
            // ---- what is left for the wall ----
            const drain = smooth(0, 15, m.count) * (1 - m.focus),
                level = Math.min(1.05, power) * mix(1.02, 0.36, drain);
            if (wave < 30) wave += dt * 13;
            surge *= Math.exp(-dt * 1.3);
            const w = wall.uniforms;
            w["level"]!.value = level;
            w["heat"]!.value = calm ? 0 : heat * (1 - dark);
            w["red"]!.value = dark;
            w["t"]!.value = t;
            w["wave"]!.value = wave;
            w["surge"]!.value = surge;
            bar_.uniforms["level"]!.value = level + surge * 0.3;
            bar_.uniforms["red"]!.value = dark;
            bar_.uniforms["room"]!.value = Math.min(1, power);
            ground["band"]!.value = level;
            dim.color.set("#ffc98a").multiplyScalar(0.03 + 1.25 * level);
            wash.intensity = 26 * level + surge * 20;
            // ---- the room ----
            const f = m.focus;
            spot.intensity = 470 * power * (1 + f * 0.25);
            spot.target.position.set(m.toward.x * 4.6 * f, 0, m.toward.z * 4.6 * f);
            spot.angle = mix(0.62, 0.42, f);
            sky.intensity = 0.42 * mix(1, 0.12, dark) * (0.3 + 0.7 * Math.min(1, power));
            // Reflections are light as well: without a lamp there is nothing to reflect.
            site.stage.scene.environmentIntensity = 0.8 * mix(0.05, 1, Math.min(1, power));
            sky.groundColor.copy(HONEY).multiplyScalar(0.16 + 0.35 * smooth(0, 15, m.count));
            // ---- ice ----
            clink -= dt;
            if (clink < 0) clink = 9 + ((t * 7.3) % 9);
            const sink = smooth(0.5, 0, clink) * smooth(-0.1, 0.1, clink);
            for (const [i, c] of cubes.entries()) {
                const q = calm ? i * 2 : t * 0.07 + i * Math.PI;
                c.position.set(
                    -0.42 + Math.cos(q) * 0.13,
                    0.43 + i * 0.13 - sink * 0.05,
                    Math.sin(q) * 0.12
                );
                c.rotation.set(0.35 + i * 0.5, q * 0.7 + i, 0.25 - i * 0.6 + sink * 0.25);
            }
            // Trays get out of the way of people.
            const ps = site.view().players,
                key = `${ps.length}${site.stage.camera.aspect.toFixed(2)}`;
            if (key !== crowd) {
                crowd = key;
                // Name tags hang over the seats. Seen from the camera, these places on the wall are free.
                const cam = site.stage.camera,
                    c = cam.position,
                    edge = Math.min(
                        5.6,
                        Math.hypot(c.y, c.z - WALL.z) *
                            Math.tan((cam.fov * Math.PI) / 360) *
                            cam.aspect +
                            0.3
                    ),
                    taken = ps
                        .map(p => site.seat(p.id).pos)
                        .filter(q => q.z < -2)
                        .map(q => c.x + ((q.x - c.x) * (WALL.z - c.z)) / (q.z - c.z))
                        .filter(x => Math.abs(x) < edge)
                        .concat(-edge, edge)
                        .sort((x, y) => x - y),
                    free = taken
                        .slice(1)
                        .map((x, i) => ({ at: (x + taken[i]!) / 2, wide: x - taken[i]! }))
                        .filter(g => g.wide > 2.2)
                        .sort((x, y) => y.wide - Math.abs(y.at) - (x.wide - Math.abs(x.at)));
                keeper.spots = free.length ? free.map(g => g.at) : [0];
                for (const g of trays)
                    g.visible = !ps.some(
                        p =>
                            P.copy(site.seat(p.id).pos).setY(g.position.y).distanceTo(g.position) < 1.95
                    );
            }
        },
        on: {
            owed(e) {
                void e;
                wave = 0;
                surge = 1.1;
            },
            over() {
                // The last one alive gets a drink.
                keeper.mix();
            },
            died() {
                keeper.start("toast", 2.4);
            }
        },
        sound(ac, out) {
            const b = (playing = band(ac, out));
            return () => {
                b.stop();
                if (playing === b) playing = null;
            };
        },
        dispose: () => baked.forEach(b => b.dispose())
    };
    return place;
}

/** Old mirror: a grey breath over everything, blind spots near the frame. */
const foxing = () =>
    picture(512, 64, g => {
        g.fillStyle = "rgba(10,9,8,.42)";
        g.fillRect(0, 0, 512, 64);
        for (let i = 0; i < 260; i++) {
            const y = Math.random() < 0.7 ? 64 - Math.random() ** 2 * 14 : Math.random() ** 2 * 10;
            g.fillStyle = `rgba(28,22,15,${0.25 + Math.random() * 0.5})`;
            g.beginPath();
            g.arc(Math.random() * 512, y, 0.4 + Math.random() * 1.6, 0, 7);
            g.fill();
        }
    });
