/**
 * A Würstelstand at three in the morning. Hot from the stand, cold from the street, and between the two a steel table on
 * which the count is squeezed in mustard. From ten it is ketchup. Turning it down means wiping it off.
 */
import {
    BoxGeometry,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DirectionalLight,
    DoubleSide,
    Group,
    HemisphereLight,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    type Object3D,
    SpotLight,
    Vector3
} from "three";
import {
    calm,
    clamp,
    fonts,
    lathe,
    merge,
    mix,
    noise,
    planar,
    put,
    reflections,
    smooth
} from "../kit.ts";
import type { Ctx } from "../../stage/act.ts";
import type { Look, Mood, Place, Site } from "../place.ts";
import { RING } from "../ring.ts";
import { floor, GROUND, type Floor } from "./floor.ts";
import { material, square, stand, taxi, trafficLight, type Current } from "./kiosk.ts";
import { bed, type Bed } from "./sound.ts";
import { steel, type Steel } from "./steel.ts";
import { crates, napkin, Pigeon, sleet, steam, tray } from "./things.ts";

/** How long the taxi takes, in seconds. */
const RIDE = 15;

export default function standl(): Place {
    const root = new Group(),
        night = new Color("#080c13"),
        look: Look = {
            background: night,
            fog: null,
            environment: null,
            environmentIntensity: 1,
            bloom: 0.5,
            bloomThreshold: 1.1,
            vignette: 0.42
        },
        /** The lamp under the awning. */ lamp = new SpotLight("#ffd09a", 0, 0, 0.66, 0.55, 2),
        sky = new HemisphereLight("#8fb0d8", "#2a2622", 0.8),
        /** The street lamp behind whoever holds the phone. */ street = new DirectionalLight(
            "#9dbbe0",
            1
        ),
        beams = new DirectionalLight("#ffedcc", 0),
        now: Current = {
            power: { value: 1 },
            bad: { value: 1 },
            rods: { value: 1 },
            lamp: { value: new Vector3(1, 0, 0) },
            blink: { value: 0 },
            city: { value: 1 },
            stand: { value: new Vector3(0, -8.2, 1) }
        },
        pigeon = new Pigeon(-4.1, GROUND, 5.0, 1.45),
        paper = napkin(),
        air = steam();
    let top: Steel,
        ground: Floor,
        snow: ReturnType<typeof sleet>,
        cab: Mesh,
        house: Mesh,
        go: Mesh,
        yard: Mesh,
        /** Screen it is laid out for. */ fits = "",
        sounds: Bed | null = null,
        /** Seconds since the taxi came, or before it does. */ ride = -14,
        crossing = 0,
        shared: Ctx["shared"] = {},
        wiping = false,
        flung = -1,
        smear = 0,
        last = { x: 0, z: 0 };
    const seats = crates(),
        /** For whoever cannot wait that long. */ rare = (from = 0) => void (ride = from),
        /** Where the taxi waits. */ park = new Vector3(6, 0, -10.6),
        at = new Vector3(),
        dir = new Vector3();

    /**
     * Off the road, left onto the square, right beside the stand. Lights on the table. Nobody there to sell anything,
     * so it backs out again and drives on.
     */
    const drive = (s: number) => {
        const R = 4,
            z0 = -18,
            quarter = (R * Math.PI) / 2,
            /** From the road to where it waits. */ yard = quarter + park.z - (z0 + R),
            road = 30,
            back = clamp((s - 8.4) / 2.3),
            d =
                s < 8.4
                    ? (road + yard) * (1 - (1 - clamp(s / 4.6)) ** 2)
                    : road + yard * (1 - back * back * (3 - 2 * back));
        if (s > 11) {
            at.set(park.x + R - 2 * (s - 11) ** 2, 0, z0);
            return dir.set(-1, 0, 0);
        }
        if (d < road) return (at.set(park.x + R + road - d, 0, z0), dir.set(-1, 0, 0));
        const a = clamp((d - road) / quarter) * (Math.PI / 2),
            rest = Math.max(0, d - road - quarter),
            // The last metre turns in towards the table.
            turn = 0.42 * smooth(0, yard - quarter, rest);
        at.set(park.x + R - Math.sin(a) * R, 0, z0 + R - Math.cos(a) * R + rest);
        return dir
            .set(-Math.cos(a) - Math.sin(a) * Math.sin(turn), 0, Math.sin(a) * Math.cos(turn))
            .normalize();
    };
    /** Short phones: the count card takes the left corner, so everything moves over and gets smaller. */
    const arrange = (site: Site) => {
        const { clientWidth: w, clientHeight: h } = site.stage.el,
            key = `${w},${h}`;
        if (key === fits) return;
        fits = key;
        const upright = w < h,
            short = upright && h < 700,
            k = short ? 0.75 : 1,
            l = short ? 0.85 : 1;
        now.stand.value.set(short ? 1.68 : 0, short ? -10.9 : -8.2, k);
        const put = (m: Mesh, x: number, y: number, z: number) => {
            m.scale.setScalar(k);
            m.position.set(
                now.stand.value.x + x * k,
                GROUND + (y - GROUND) * k,
                now.stand.value.y + (z + 8.2) * k
            );
        };
        put(house, 0, 0, 0);
        put(air.pot, 0, -0.12, -7.72);
        go.scale.setScalar(l);
        go.position.set(
            short ? 5.02 : upright ? 5.1 : 5.85,
            GROUND * (1 - l),
            short ? -9 : upright ? -11.2 : -9.8
        );
        ground.u.goAt.value.set(go.position.x, GROUND + 4.3 * l, go.position.z);
        yard.visible = !upright;
        cab.scale.setScalar(upright ? 0.85 : 1);
        park.set(short ? 6.45 : upright ? 6.15 : 7.6, 0, short ? -10.4 : -10.6);
    };
    const lights = (dt: number, t: number, m: Mood) => {
        crossing += dt;
        const l = now.lamp.value,
            u = crossing % 21;
        let r = 0,
            a = 0,
            g = 0;
        if (m.dark > 0.4) r = 1;
        // From ten up the crossing gives up on us: amber, blinking, each at their own risk.
        else if (m.heat > 0.02) a = calm ? 1 : +(t % 1.1 < 0.6);
        // The Austrian way: green blinks four times before it goes.
        else if (u < 7) g = 1;
        else if (u < 11) g = calm ? 1 : +((u - 7) % 1 > 0.5);
        else if (u < 13) a = 1;
        else if (u < 19.6) r = 1;
        else r = a = 1;
        // Bulbs, not diodes: they need a moment.
        const k = Math.min(1, dt * 14);
        l.set(mix(l.x, r, k), mix(l.y, a, k), mix(l.z, g, k));
    };

    return {
        root,
        look,
        view: { phone: 44, desk: 34 },
        dice: { die: "enamel", skin: "#ffffff", felt: "#e8820e" },
        wear: {
            cup: [0.56, 0.55, 0.53],
            die: [1.7, 1.7, 1.7],
            stays: 0.4,
            dry: 40,
            film: [1.5, 1.53, 1.58]
        },
        seats,
        async build(site: Site) {
            const { low } = site;
            // The letters come while the rest is being built.
            const letters = fonts("400 40px 'Lilita One'");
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
                    const b = new Mesh(
                        new BoxGeometry(w, h, 0.2),
                        new MeshBasicMaterial({
                            color: new Color(c).multiplyScalar(k),
                            side: DoubleSide
                        })
                    );
                    b.position.set(x, y, z);
                    b.lookAt(0, 0, 0);
                    s.add(b);
                };
                s.background = new Color("#0b1119");
                box("#ffc98a", 7, 9, 2.4, 0, 3.4, -9);
                box("#ff6a22", 9, 6, 0.3, 0, 5.4, -7);
                box("#fff0d0", 5, 5, 0.6, 0, 9, -2);
                box("#86a9d6", 1.5, 14, 5, 3, 6, 10);
                box("#5f7ea6", 0.8, 4, 10, -11, 3, 2);
                box("#14171b", 1, 30, 30, 0, -7, 0);
            });
            await site.breathe();
            ground = floor(low ? 512 : 1024, night, now);
            await site.breathe();
            await letters;
            top = await steel(1024, site.breathe, now);
            const plate = new Mesh(
                planar(new CircleGeometry(4.96, 96).rotateX(-Math.PI / 2), 5),
                top.material
            );
            plate.receiveShadow = true;
            const metal = new MeshStandardMaterial({
                    color: "#aab0b3",
                    metalness: 0.9,
                    roughness: 0.27
                }),
                rim = new Mesh(
                    merge([
                        lathe(
                            [
                                [4.95, 0],
                                [5.02, 0.028],
                                [5.1, 0.01],
                                [5.16, -0.06],
                                [5.17, -0.16],
                                [5.1, -0.24],
                                [4.9, -0.24]
                            ],
                            low ? 80 : 128
                        ),
                        put(new CylinderGeometry(4.9, 1.4, 0.7, 48, 1, true), 0, -0.55, 0),
                        put(new CylinderGeometry(0.42, 0.42, 2.4, 24), 0, -1.5, 0),
                        put(new CylinderGeometry(1.9, 2.1, 0.14, 40), 0, GROUND + 0.07, 0)
                    ]),
                    metal
                );
            rim.castShadow = true;
            await site.breathe();
            const mat = material(now);
            house = new Mesh(merge(stand()), mat);
            go = new Mesh(merge(trafficLight(0, 0)), mat);
            yard = new Mesh(merge(square()), mat);
            await site.breathe();
            cab = new Mesh(taxi(), mat);
            cab.visible = false;
            snow = sleet(low ? 420 : 1100);
            const food = tray();
            food.position.set(-0.74, 0, 4.2);
            food.scale.setScalar(0.92);
            food.rotation.y = 0.07;
            air.plate.position.set(-0.85, 0.35, 4);
            air.plate.rotation.x = -0.5;
            lamp.position.set(0.9, 12, -4.4);
            lamp.target.position.set(0, 0, 0.3);
            lamp.castShadow = true;
            lamp.shadow.mapSize.setScalar(low ? 1024 : 2048);
            lamp.shadow.camera.near = 6;
            lamp.shadow.camera.far = 22;
            lamp.shadow.bias = -0.0006;
            lamp.shadow.normalBias = 0.02;
            lamp.shadow.radius = 4;
            street.position.set(6, 8, 11);
            root.add(
                plate,
                rim,
                ground.mesh,
                house,
                go,
                yard,
                cab,
                snow.mesh,
                air.pot,
                air.plate,
                food,
                paper,
                pigeon.root
            );
            root.add(lamp, lamp.target, sky, street, beams, beams.target);
            arrange(site);
            shared = site.shared;
            shared["rare"] = rare;
        },
        dispose() {
            top?.goo.dispose();
            // The next Standl may be there already.
            if (shared["rare"] === rare) delete shared["rare"];
        },
        sync() {
            wiping = false;
            flung = -1;
            smear = 0;
            paper.visible = false;
            now.rods.value = 1;
        },
        on: {
            settled(e) {
                pigeon.wake(e.bust ? 1 : 0.55);
            },
            owed(e) {
                top.u.reach.value = e.from;
                wiping = true;
                flung = -1;
            },
            async died(_, ctx) {
                pigeon.flee();
                await ctx.clock.wait(950);
                sounds?.start();
            }
        },
        update(dt, t, m, site) {
            arrange(site);
            const p = m.power,
                u = top.u,
                f = ground.u;
            // Iron stays hot when the light is gone.
            const rods = now.rods,
                want = clamp(p, 0, 1) * (0.86 + 0.14 * m.heat);
            rods.value += (want - rods.value) * Math.min(1, dt * (want > rods.value ? 3 : 0.55));
            now.power.value = p;
            // The S has been like this since summer. Slow, and never quite the same.
            const n = noise(t * 0.55, 17);
            now.bad.value = calm
                ? 0.12
                : 0.07 + 0.75 * smooth(0.62, 0.7, n) * (0.8 + 0.2 * noise(t * 5, 3));
            lights(dt, t, m);

            // ---- the taxi ----
            ride += dt;
            if (ride > RIDE) ride = -(24 + 26 * noise(t, 41));
            const here = ride > 0 && ride < RIDE;
            if (here && !cab.visible) sounds?.pass();
            cab.visible = here;
            let beam = 0,
                facing = 0;
            now.blink.value = 0;
            if (here) {
                drive(ride);
                cab.position.set(at.x, GROUND, at.z);
                cab.rotation.y = Math.atan2(dir.x, dir.z);
                beam = smooth(0, 1.2, ride) * smooth(RIDE, RIDE - 1, ride);
                now.blink.value = ride > 2.2 && ride < 4.7 && (calm || ride % 0.72 < 0.36) ? 1 : 0;
                const l = Math.hypot(at.x, at.z);
                facing =
                    smooth(0.45, 0.97, (-at.x * dir.x - at.z * dir.z) / l) * beam * smooth(50, 26, l);
                // So low that it lights cards, cup and die, and hardly the table: that one knows about shadows.
                beams.position.set(at.x, 0.9, at.z);
            }
            beams.intensity = facing * 2.4;
            f.carOn.value = beam;
            f.car.value.set(at.x + dir.x * 2.5, GROUND + 0.9, at.z + dir.z * 2.5);
            f.dir.value.copy(dir);
            f.blink.value = now.blink.value * 0.5;
            u.car.value.set(at.x + dir.x * 2.4, 2.6, at.z + dir.z * 2.4);
            u.carOn.value = facing;
            if (facing) {
                const cup = (site.shared["cup"] as { group: Object3D } | undefined)?.group.position,
                    die = (site.shared["die"] as Object3D | undefined)?.position;
                u.cup.value.set(cup?.x ?? 0, cup?.z ?? 0, cup ? Math.max(2.15, cup.y) : 0);
                u.die.value.set(die?.x ?? 0, die?.z ?? 0, die ? die.y + 0.45 : 0);
            }

            // ---- light ----
            const f_ = m.focus;
            lamp.intensity = 760 * p * (1 + 0.2 * f_);
            lamp.angle = mix(0.66, 0.4, f_);
            // From the front, so that the winner has a face.
            lamp.position.set(mix(0.9, -m.toward.x * 3.5, f_), 12, mix(-4.4, -m.toward.z * 3.5, f_));
            lamp.target.position.set(m.toward.x * 5.2 * f_, 0, mix(0.3, m.toward.z * 5.2, f_));
            // The whole street hangs on the same fuse as the stand.
            const city = (now.city.value = mix(1, 0.05, m.dark));
            sky.intensity = (0.55 + 0.25 * p) * city;
            street.intensity = 1.25 * city;
            const w = now.lamp.value;
            f.go.value.setRGB(w.x + w.y, w.x * 0.02 + w.y * 0.42 + w.z * 0.85, w.z * 0.36);
            u.go.value.set(w.x + w.y, w.x * 0.02 + w.y * 0.42 + w.z * 0.85, w.z * 0.36);
            u.power.value = f.power.value = p;
            u.rods.value = f.rods.value = rods.value;
            u.heat.value = m.heat;

            // ---- the count ----
            u.n.value = clamp(m.count, 0, 15);
            // The napkin only leaves something behind once it moves.
            if (wiping && m.count < u.reach.value - 0.4) smear = 1;
            smear = Math.max(0, smear - dt * 0.3);
            u.smear.value = smear;
            if (wiping) {
                const a = RING.at(clamp(m.count, 0, 15) + 0.55),
                    R = 4.4;
                paper.visible = true;
                last = { x: Math.cos(a) * R, z: Math.sin(a) * R };
                paper.position.set(last.x, 0.3, last.z);
                paper.rotation.set(
                    0.2 * Math.sin(m.count * 5),
                    -a + m.count * 0.7,
                    0.2 * Math.cos(m.count * 4)
                );
                if (m.count < 0.35 && smear > 0) {
                    wiping = false;
                    flung = 0;
                }
            } else if (flung >= 0) {
                // Over the edge. The bin is two steps away.
                flung += dt;
                const k = clamp(flung / 0.62);
                paper.position.set(
                    mix(last.x, -4.6, k),
                    mix(0.3, GROUND + 0.3, k * k) + Math.sin(k * Math.PI) * 0.9,
                    mix(last.z, 6.1, k)
                );
                paper.rotation.x += dt * 7 * (1 - k);
                paper.rotation.z += dt * 5 * (1 - k);
                if (flung > 14) {
                    flung = -1;
                    paper.visible = false;
                }
            }

            // ---- company ----
            // With nine and more there are crates all round, so it keeps its distance.
            const full = site.view().players.length > 8;
            pigeon.x = full ? -5.9 : -4.1;
            pigeon.z = full ? 7.1 : 5;
            pigeon.update(dt, t, m.heat);
            air.u.t.value = calm ? 3 : t;
            air.u.much.value = 0.8 + 0.9 * m.heat;
            air.u.power.value = clamp(p);
            air.u.rods.value = rods.value;
            snow.u.t.value = calm ? 1.3 : t;
            snow.u.power.value = clamp(p);
            snow.u.city.value = city;
            snow.u.car.value = facing;
        },
        sound(ac, out) {
            const b = (sounds = bed(ac, out));
            return () => {
                b.stop();
                if (sounds === b) sounds = null;
            };
        }
    };
}
