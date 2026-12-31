/**
 * Under arch 15 of the city railway. The table is a turntable: the count is printed into the grooves, the needle
 * follows it inwards, and "owe drahn" is what the neighbours shout.
 */
import {
    BackSide,
    BoxGeometry,
    Color,
    Group,
    HemisphereLight,
    InstancedMesh,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    SpotLight,
    type Texture
} from "three";
import { MAX_PLAYERS } from "../../game/engine.ts";
import { BEATS } from "../../moments/beats.ts";
import { ease } from "../../stage/clock.ts";
import { calm, clamp, fonts, mix, reflections, rng, smooth } from "../kit.ts";
import type { Look, Mood, Place, Site } from "../place.ts";
import { room } from "./room.ts";
import { BPM, music, type Music } from "./sound.ts";
import { lit, single, turntable } from "./table.ts";

const TRAIN = 6.5,
    TYPE = "40px 'Saira Stencil One'";

export default function club(): Place {
    const root = new Group(),
        look: Look = {
            background: new Color("#0a0807"),
            fog: { color: new Color("#0d0a08"), near: 4, far: 34 },
            environment: null,
            environmentIntensity: 0.5,
            steady: true,
            bloom: 0.5,
            bloomThreshold: 1,
            vignette: 0.42
        },
        key = new SpotLight("#ffe3bd", 0, 0, 0.62, 0.55, 2),
        left = new SpotLight("#c3d02a", 0, 0, 0.6, 0.8, 2),
        right = new SpotLight("#ff2a12", 0, 0, 0.6, 0.8, 2),
        fill = new HemisphereLight("#cdb79a", "#2a1c14", 1),
        r = rng(Date.now() & 0xffff);
    const metal = new MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.7 }),
        black = new MeshStandardMaterial({ vertexColors: true, roughness: 0.58 });
    let table: ReturnType<typeof turntable>,
        arch: ReturnType<typeof room>,
        song: Music | null = null,
        /** Set by a turned down count, falls back to 0. */ back = 0,
        up = 1,
        /** Speed of the arm when it is knocked off the record. */ hop = 0,
        air = 0,
        needle = 5.5,
        spin = 0,
        beats = 0,
        train = -1,
        /** Seconds until the next train. */ wait = 14 + r() * 10,
        seats = "",
        gone = false;

    const vinyl = new MeshStandardMaterial({ vertexColors: true, roughness: 0.4 });
    const arrange = (site: Site) => {
        const at = site.view().players.map(p => site.seat(p.id).pos),
            now = at.map(p => p.x.toFixed(1) + p.z.toFixed(1)).join();
        if (now === seats) return;
        seats = now;
        table.settle(at.map(p => Math.atan2(p.x, -p.z)));
    };
    const reprint = async (site: Site) => {
        // Nothing to do when the typeface never came, or when everybody has left.
        for (let i = 0; !(await document.fonts.load(TYPE).catch(() => [])).length; i++) {
            if (gone || i > 9) return;
            await new Promise(r => setTimeout(r, 2000));
        }
        const done = new Map<Texture, Texture>(),
            all = new Set<MeshStandardMaterial>();
        root.traverse(o => {
            const m = (o as Mesh).material as MeshStandardMaterial | undefined;
            if (m?.map?.userData["again"]) all.add(m);
        });
        for (const m of all) {
            const old = m.map!,
                make = old.userData["again"] as () => Promise<Texture>;
            if (!done.has(old)) done.set(old, await make());
            await site.breathe();
            m.map = done.get(old)!;
        }
        for (const [old, now] of done) {
            old.dispose();
            if (gone) now.dispose();
        }
    };
    return {
        root,
        look,
        dispose: () => void (gone = true),
        view: { phone: 46, desk: 36 },
        dice: { die: "enamel", skin: "#80706a", felt: "#8d9a2c" },
        wear: { cup: [0.6, 0.43, 0.2], die: [0.62, 0.48, 0.3], stays: 0.75, dry: 12 },
        seats: [new InstancedMesh(single(), vinyl, MAX_PLAYERS)],
        async build(site) {
            // Bricks need no typeface, so they are laid while it is on its way.
            const letters = fonts("family=Saira+Stencil+One", [TYPE]);
            look.environment = reflections(site, s => {
                const wall = (
                    w: number,
                    h: number,
                    d: number,
                    x: number,
                    y: number,
                    z: number,
                    c: string,
                    k = 1
                ) => {
                    const m = new Mesh(
                        new BoxGeometry(w, h, d),
                        new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k) })
                    );
                    m.position.set(x, y, z);
                    s.add(m);
                };
                const shell = new Mesh(
                    new BoxGeometry(30, 14, 30),
                    new MeshBasicMaterial({ color: "#1d1511", side: BackSide })
                );
                s.add(shell);
                // A big pale sheet above, the three lamps, and the window.
                wall(9, 0.1, 5, -2, 6.5, 2, "#ffe3bd", 1.7);
                wall(3, 3, 0.2, -8, 3, -12, "#c3d02a", 5);
                wall(3, 3, 0.2, 8, 3, -12, "#ff2a12", 6);
                wall(5, 2, 0.2, 0, 2, -14, "#ff9a2e", 2.4);
            });
            await site.breathe();
            arch = room(site, metal, black);
            await arch.shell();
            // A slow line must not hold up the table. The letters are printed again when they arrive.
            const late = await Promise.race([
                letters.then(() => false),
                new Promise<boolean>(done => setTimeout(() => done(true), 600))
            ]);
            table = turntable(site, metal, black);
            await table.build();
            await site.breathe();
            await arch.furnish();
            root.add(table.root, arch.root);
            if (late) void letters.then(() => reprint(site));

            key.position.set(-3.2, 12, 4.2);
            key.castShadow = true;
            key.shadow.mapSize.setScalar(site.low ? 1024 : 2048);
            key.shadow.camera.near = 5;
            key.shadow.camera.far = 20;
            key.shadow.bias = -0.0004;
            key.shadow.normalBias = 0.03;
            const [a, , b] = arch.lamps;
            left.position.set(a!.x, a!.y - 0.5, a!.z);
            right.position.set(b!.x, b!.y - 0.5, b!.z);
            lit.left.value.copy(left.position);
            lit.right.value.copy(right.position);
            root.add(key, key.target, left, left.target, right, right.target, fill);
        },
        sync(v) {
            back = hop = air = 0;
            lit.twist.value = lit.flash.value = 0;
            train = -1;
            needle = v.phase === "playing" && v.total ? mix(4.86, 4.38, v.total / 15) : 5.5;
            up = v.phase === "playing" && v.total ? 0 : 1;
        },
        update(dt, t, m: Mood, site) {
            arrange(site);
            const n = m.count,
                on = m.power,
                wild = m.heat * (1 - m.dark);
            // The music is the clock. Without sound the same beat goes on quietly by itself.
            beats = song ? song.beat() : beats + (dt * BPM) / 60;
            const beat = beats % 1,
                alive = clamp(on * 1.4) * (1 - m.dark),
                push = Math.exp(-beat * 5.5) * Math.min(1, beat * 30);
            song?.tune(
                clamp(0.04 + (n / 15) ** 1.5 * 0.96),
                m.dark > 0.02 || on < 0.2 || back > 0.55 ? 0 : 1
            );

            // A train every half minute or so.
            if (train >= 0) {
                train += dt;
                if (train > TRAIN + 2.5) {
                    train = -1;
                    wait = 24 + r() * 26;
                }
            } else if ((wait -= dt) < 0) {
                train = 0;
                song?.train(undefined, TRAIN);
            }
            const over = train >= 0 ? smooth(0, 1.8, train) * (1 - smooth(TRAIN - 2, TRAIN, train)) : 0;
            if (!calm)
                arch.swings.forEach((s, i) => {
                    // Air, then the train, then nerves.
                    s.tx = Math.sin(t * 0.5 + i * 2) * 0.012;
                    s.tz = Math.sin(t * 0.37 + i) * 0.015;
                    s.kick(
                        Math.sin(t * (2.5 + i * 0.13)) * over * dt * 1.05,
                        Math.sin(t * (2.2 + i * 0.21) + 1) * over * dt * 0.7
                    );
                    if (beat < dt * 2) s.kick(0, wild * 0.05 * (i % 2 ? -1 : 1));
                });

            // The needle goes inwards with the count. Off it goes at zero, and when somebody turns it down.
            back = Math.max(0, back - dt * 0.7);
            const rest = n < 0.5 || back > 0.25 || m.dark > 0.5,
                goal =
                    rest && m.dark < 0.5
                        ? 5.55
                        : mix(4.86, 4.38, clamp(n / 15)) - smooth(15, 16, n) * 0.4;
            needle += (goal - needle) * Math.min(1, dt * 6);
            up += ((rest ? 1 : 0) - up) * Math.min(1, dt * (rest ? 14 : 7));
            // Knocked off: it flies up, comes down, bounces once in the air and stays there.
            hop += ((0 - air) * 170 - hop * 11) * Math.min(dt, 0.033);
            air += hop * Math.min(dt, 0.033);
            const jump = calm ? 0 : (wild * push * 0.012 + over * Math.sin(t * 60) * 0.0015) * (1 - up);
            table.needle(
                needle + (calm ? 0 : Math.sin(t * 3.49) * 0.012),
                up,
                jump + Math.max(air, -0.12 * up)
            );
            table.fader(n);

            // In time the dots hardly move. The hotter it gets, the faster they run. Turned down, they run home.
            spin += dt * (calm ? 0.005 : (0.012 + wild * 0.09) * alive - back * 1.6);
            lit.spin.value = spin % (Math.PI * 2);
            lit.time.value = calm ? 0 : t;
            lit.count.value = n;
            lit.power.value = on;

            arch.update({
                dt,
                t: calm ? 0 : t,
                power: on,
                dark: m.dark,
                // The hand on the record is a shove in the cones too.
                kick: calm ? push * alive * 0.03 : push * alive * (0.1 + 0.1 * (n / 15)) + air * 0.8,
                level: m.dark > 0.5 ? 0 : n + 0.5 + push * alive * (calm ? 0 : 0.7),
                train,
                long: TRAIN,
                shaking: calm ? 0 : Math.max(over, wild * push * 0.5)
            });

            // Lights. The winner gets the big lamp.
            const f = m.focus,
                x = m.toward.x * f * 3.6,
                z = m.toward.z * f * 3.6;
            key.target.position.set(x, 0, z);
            key.angle = mix(0.62, 0.36, f);
            key.intensity = 620 * on * mix(1, 1.25, f);
            const swing = (i: number) => arch.swings[i]!;
            left.target.position.set(-2.3 + swing(0).x * 12, 0, 0.4 + swing(0).z * 12);
            right.target.position.set(1.9 + swing(2).x * 12, 0, 0.6 + swing(2).z * 12);
            left.intensity = 260 * on * (1 - f * 0.4);
            right.intensity = 300 * on * (1 + wild * 0.5) * (1 - f * 0.4);
            lit.leftColour.value.set("#c3d02a").multiplyScalar(1.1 * on);
            lit.rightColour.value.set("#ff2a12").multiplyScalar(1.5 * on);
            fill.intensity = 0.12 + 0.7 * on * (1 - f * 0.4);
            const { scene } = site.stage;
            if (scene.environment === look.environment) scene.environmentIntensity = 0.06 + 0.44 * on;
        },
        on: {
            async owed(_, ctx) {
                // The life goes down on the table, and a hand goes down on the record.
                await ctx.clock.wait(BEATS.slam);
                back = 1;
                song?.scratch();
                if (calm) return;
                hop = 3.4;
                void ctx.clock.tween(420, k => (lit.flash.value = (1 - k) ** 2));
                // A whole turn back, so the print ends the right way up. Then the grip slips a little.
                await ctx.clock.tween(560, k => (lit.twist.value = -Math.PI * 2 * k), ease.inOut);
                await ctx.clock.tween(260, k => (lit.twist.value = Math.sin(k * Math.PI) * 0.12));
                lit.twist.value = 0;
            }
        },
        sound(ac, out) {
            song = music(ac, out);
            const mine = song;
            return () => {
                mine.stop();
                if (song === mine) song = null;
            };
        }
    };
}
