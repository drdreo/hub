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
    cocktail,
    olive,
    sip,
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
            // It goes out together with everything else, further than elsewhere: see `update`.
            steady: true,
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
            ember: { value: 0 }
        },
        /** The same table in the mirror. */ veil: IUniform = { value: 0.5 },
        /** `at`: how much bigger and higher the wall is than it was drawn. */
        ground: Record<string, IUniform> = {
            band: { value: 1 },
            at: { value: [1, 0] },
            trays: { value: 1 }
        },
        /** The wall across the room. On a phone it stands where neither count nor names cover it. */
        front = new Group(),
        /** What only a computer sees. */ wings = new Group(),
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
        playing: Band | null = null,
        drink: { glass: Mesh; red: Mesh } | null = null,
        /** Seconds since it was put on the counter. */ slid = 1e3,
        from = 0,
        goes = 0,
        /** The last one, on its way out. */ leaves = false;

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
        const onyx = (dimmer: IUniform) => {
            const m = new MeshStandardMaterial({
                map: top,
                roughnessMap: gloss,
                metalnessMap: gloss,
                metalness: 1
            });
            m.onBeforeCompile = lit;
            m.userData["veil"] = dimmer;
            return m;
        };
        function lit(
            this: Material,
            s: { uniforms: object; vertexShader: string; fragmentShader: string }
        ) {
            Object.assign(s.uniforms, table, { veil: this.userData["veil"] });
            s.vertexShader = `varying vec2 vAt;\n${s.vertexShader}`.replace(
                "#include <begin_vertex>",
                "#include <begin_vertex>\nvAt=position.xz;"
            );
            s.fragmentShader = `varying vec2 vAt;uniform float lamps[16];uniform float ember,veil;
${s.fragmentShader}`
                .replace(
                    "#include <map_fragment>",
                    `#include <map_fragment>
float clearK=clamp(diffuseColor.a,0.,1.),rr=length(vAt),sl=mod(atan(vAt.y,abs(vAt.x)<1e-4?1e-4:vAt.x)-${(RING.from - RING.step / 2).toFixed(6)},6.2831853)/${RING.step.toFixed(6)};
int id=int(clamp(floor(sl),0.,15.));bool lit=sl<16.;float bad=sl>=10.?1.:0.;
float L=lit?lamps[id]:0.,fx=fract(sl)-.5;
vec3 pane=diffuseColor.rgb;
// Without a lamp behind it onyx is a dark, dull stone.
diffuseColor.rgb*=mix(1.,mix(.06,.07,bad),clearK);`
                )
                .replace(
                    "#include <emissivemap_fragment>",
                    `float mid=(${(4.02 + RING.out).toFixed(2)}-.5*floor(sl)/15.)*.5,dr=rr-mid,far=dr*dr*3.2+fx*fx*3.4;
vec3 warm=mix(mix(vec3(1.,.2,.04),vec3(1.,.76,.47),smoothstep(.1,.8,L)),vec3(1.75,.73,.33),bad);
vec3 glow=pow(max(pane,0.),vec3(1.+.7*(1.-min(1.,L))))*warm*L*(1.05+1.25*exp(-far*1.6));
// The wire in the lamp takes a while to go cold.
glow+=pane*vec3(1.,.05,.015)*ember*(exp(-dr*dr*100.-fx*fx*14.8)*7.+.35)*(lit?step(.01,L+.02):0.);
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
outgoingLight*=1.-.97*brassK*smoothstep(.06,.36,L)*smoothstep(.035,.06,.5-abs(fx))*smoothstep(.05,.09,${RING.out.toFixed(2)}-rr)*smoothstep(.05,.09,rr-(4.02-.5*floor(sl)/15.));
outgoingLight=max(outgoingLight*veil,0.);
#include <opaque_fragment>`
                );
        }
        const face = onyx({ value: 1 });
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
            s.fragmentShader =
                `varying vec3 vW;uniform float band,trays;uniform vec2 at;\n${s.fragmentShader}`.replace(
                    "#include <emissivemap_fragment>",
                    `vec3 ray=reflect(normalize(vW-cameraPosition),vec3(0.,1.,0.));
float go=(${WALL.z.toFixed(1)}-vW.z)/min(-.01,ray.z);go=clamp(go,0.,200.);vec3 hit=vW+ray*go;hit.xy=vec2(hit.x,hit.y-at.y)/at.x;
float pane=(1.-smoothstep(.02,.05,abs(mod(hit.x+${(WALL.bay / 2).toFixed(2)},${WALL.bay.toFixed(1)})-${(WALL.bay / 2).toFixed(2)})-1.68));
float b=smoothstep(${(WALL.low - 0.25).toFixed(2)},${(WALL.low + 0.3).toFixed(2)},hit.y)*(1.-smoothstep(${(WALL.high - 0.4).toFixed(2)},${(WALL.high + 0.35).toFixed(2)},hit.y));
if(vW.z>${WALL.z.toFixed(1)})totalEmissiveRadiance+=vec3(.42,.19,.055)*band*b*pane*(.35+diffuseColor.r*.6)*exp(-go*.05);`
                );
            // What stands close to the floor takes light away from it: the table, and its trays.
            s.fragmentShader = s.fragmentShader.replace(
                "#include <map_fragment>",
                `#include <map_fragment>
vec2 f=vW.xz;float eight=max(max(abs(f.x),abs(f.y)),(abs(f.x)+abs(f.y))*.7071);
float open=mix(.25,1.,smoothstep(3.6,6.4,eight));
vec2 g=vec2(abs(f.x),f.y)-vec2(4.05,4.05);g=vec2(g.x-g.y,g.x+g.y)*.7071;
g=max(abs(g)-vec2(.75,.3),0.);open*=1.-trays*.72*(1.-smoothstep(.05,.8,length(g)));
diffuseColor.rgb*=open;`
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
        root.add(front, wings);
        add(bodyBrass, brass, true);
        // Waxed, not lacquered: right in front of a lamp lacquer would show the lamp.
        const waxed = mahogany.clone();
        waxed.roughness = 0.62;
        add(room.panelling(), waxed, false, front);
        const brushed = brass.clone();
        brushed.roughness = 0.75;
        add(room.panelBrass(), brushed, false, front);
        add(room.ledge(), black, false, front);
        add(room.sideTables("wood"), mahogany, false, wings);
        add(room.sideTables("brass"), brass, false, wings);
        add(room.benches(), leather, false, wings);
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
        add(sheets([back, ...sides, far]), wall, false, front);
        bar_ = bottleMaterial();
        add(bottles(), bar_, false, front);
        drink = {
            glass: add(cocktail(), bar_, false, front),
            red: add(sip(), bar_, false, front)
        };
        keeper.served = x => {
            slid = 0;
            from = x;
            leaves = false;
            return (goes = guest(site));
        };
        keeper.asked = () => {
            // He needs some room: his head, and both hands in front of him.
            const free = gaps(site, 0.9, 2.4).filter(g => g[1] - g[0] > 1.6);
            keeper.spots = free.length ? free.map(g => (g[0] + g[1]) / 2) : [0];
        };
        dim = new MeshBasicMaterial({ map: stone, color: "#ffffff" });
        add(room.lanterns(), dim, false, front);
        add(room.sideTables("glow"), dim, false, wings);

        // ---- the same again, behind the mirror ----
        const twin = new Group();
        twin.scale.z = -1;
        twin.position.z = WALL.z * 2;
        root.add(twin);
        add(plate, onyx(veil), false, twin);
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
        front.add(pane);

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
            add(room.trayWood(), mahogany, true, t);
            add(room.trayTop(), black, false, t);
            add(room.trayBrass(), brass, false, t);
            root.add(t);
        }
        const [a, b] = trays as [Group, Group];
        add(coupe().translate(0.3, 0.06, 0), glass, false, a).renderOrder = 4;
        add(
            merge([
                ...olive().map(g => g.translate(0.3, 0.06, 0)),
                put(napkin(), 0.3, -0.012, 0.0, 0, 0.12, 0)
            ]),
            stuff,
            true,
            a
        );
        add(whisky().translate(-0.42, 0, 0), stuff, true, b);
        add(tumbler().translate(-0.42, 0, 0), glass, false, b).renderOrder = 4;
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
        wash.position.set(0, -2.3, WALL.z + 1.9);
        root.add(spot, spot.target, sky, wash);
    }

    /** Local place on the wall to a pixel of the page. */
    const pixel = (site: Site, x: number, y: number) => {
        const r = site.stage.el.getBoundingClientRect();
        P.set(x, y, WALL.z + 0.3);
        front.localToWorld(P).project(site.stage.camera);
        return { x: r.left + ((P.x + 1) / 2) * r.width, y: r.top + ((1 - P.y) / 2) * r.height };
    };
    /** Stretches of the wall between two heights that no name, count or button covers, the best one first. */
    function gaps(site: Site, y0: number, y1: number): [number, number][] {
        front.updateWorldMatrix(true, false);
        const a = pixel(site, 0, WALL.low + y1),
            b = pixel(site, 1, WALL.low + y0),
            u = b.x - a.x,
            edge = Math.min(7.5, site.stage.el.clientWidth / 2 / u),
            free: [number, number][] = [];
        let at = -edge;
        const taken = [...document.querySelectorAll(".pl-tag, .pl-count, .pl-roster, .od-sound")]
            .map(e => e.getBoundingClientRect())
            .filter(r => r.width && r.bottom > a.y && r.top < b.y)
            .map(r => [(r.left - a.x) / u, (r.right - a.x) / u] as const)
            // The posts between the panes hide him as well.
            .concat(
                [-2, -1, 0, 1].map(
                    i => [(i + 0.5) * WALL.bay - 0.2, (i + 0.5) * WALL.bay + 0.2] as const
                ),
                [[edge, edge]]
            )
            .sort((p, q) => p[0] - q[0]);
        for (const [l, r] of taken) {
            if (l > at) free.push([Math.max(at, -edge), Math.min(l, edge)]);
            at = Math.max(at, r);
        }
        const worth = ([l, r]: [number, number]) => Math.min(4, r - l) - Math.abs(l + r) / 4;
        return free.sort((p, q) => worth(q) - worth(p));
    }
    /** The place on the counter in front of whoever is on turn, or of the winner. */
    function guest(site: Site) {
        const v = site.view(),
            id = v.phase === "over" ? v.winner : v.turn,
            free = gaps(site, 0, 0.9).filter(g => g[1] - g[0] > 0.9),
            s = id ? site.seat(id).pos : null,
            c = site.stage.camera.position,
            k = front.scale.x;
        // I sit on this side. For me it goes to the right, where I can reach it.
        const want = !s || s.z > 0 ? 99 : (c.x + ((s.x - c.x) * (WALL.z - c.z)) / (s.z - c.z)) / k;
        let best = 0,
            off = 1e9;
        for (const [l, r] of free) {
            // In a narrow gap it stands in the middle.
            const half = Math.min(0.75, (r - l) / 2),
                x = clamp(want, l + half, r - half);
            // It has to travel, or nobody sees that it does.
            const d = Math.abs(x - want) + (Math.abs(x - from) < 1 ? 5 : 0);
            if (d < off) {
                off = d;
                best = x;
            }
        }
        return best;
    }

    const place: Place = {
        root,
        look,
        view: { phone: 46, desk: 35 },
        dice: { die: "bone", skin: "#6d6a62", felt: "#8a5a22" },
        // Breath of a cold cup: cooler than the veins, and gone before there are many.
        wear: { cup: [2.15, 2.2, 2.25], die: [1.45, 1.5, 1.5], stays: 0.05, dry: 20 },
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
            // In the mirror it is a reflection and not a second scale. Only in the dark they are the same.
            veil.value = mix(0.5, 1, dark);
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
            // ---- the drink on the counter ----
            if (keeper.doing === "shake" && !leaves && slid < 900) {
                // Make room for the next one.
                leaves = true;
                slid = 0;
                from = drink!.glass.position.x;
            }
            slid += dt;
            {
                const { glass, red } = drink!,
                    out = leaves ? smooth(0, 1.6, slid) : 0,
                    push = leaves ? 1 : smooth(0, 0.35, slid),
                    way = leaves ? 0 : 1 - (1 - clamp((slid - 0.3) / 2)) ** 2.4,
                    x = leaves ? from + out * out * (from < 0 ? -9 : 9) : mix(from, goes, way),
                    // Somebody drinks: three sips, and it is empty.
                    left = leaves
                        ? 0
                        : 1 -
                          0.25 * smooth(5, 5.6, slid) -
                          0.3 * smooth(9, 9.6, slid) -
                          0.45 * smooth(13, 13.7, slid);
                glass.visible = slid < (leaves ? 1.6 : 900);
                red.visible = glass.visible && left > 0.05;
                glass.position.set(x, WALL.low, WALL.z + mix(0.16, 0.7, push));
                red.position.copy(glass.position).y += 0.52 * 1.2;
                glass.scale.setScalar(1.2);
                red.scale.setScalar(1.2 * Math.cbrt(Math.max(0.001, left)));
            }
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
                const upright = site.stage.camera.aspect < 1,
                    k = upright ? 1.35 : 1,
                    lift = upright ? 2.55 : 0;
                front.scale.setScalar(k);
                front.position.set(0, lift, WALL.z * (1 - k));
                ground["at"]!.value = [k, lift];
                wings.visible = !upright;
                keeper.asked();
                for (const g of trays)
                    g.visible = !ps.some(
                        p =>
                            P.copy(site.seat(p.id).pos).setY(g.position.y).distanceTo(g.position) < 1.95
                    );
                ground["trays"]!.value = trays[0]!.visible ? 1 : 0;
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
