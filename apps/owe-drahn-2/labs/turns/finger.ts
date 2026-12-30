import {
    AmbientLight,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DirectionalLight,
    DoubleSide,
    Group,
    LatheGeometry,
    Mesh,
    MeshStandardMaterial,
    PMREMGenerator,
    Vector2
} from "three";
import { ToneMappingMode } from "postprocessing";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { TABLE } from "../../src/stage/stage.ts";
import { pointingHand } from "./hand.ts";
import { Spring } from "./pawns.ts";
import { lean, type Take } from "./show.ts";
import { sound } from "./sound.ts";

/** Someone points at you. A big gloved hand on a post, like a signpost that has it in for you personally. */
export const finger = (): Take & { carrier: Group } => {
    const carrier = new Group(),
        yaw = new Group(),
        pitch = new Group(),
        roll = new Group(),
        sPitch = new Spring(-0.1, -0.1, 15, 0.45),
        sRoll = new Spring(0.35, 0.35, 14, 0.55),
        sPoke = new Spring(0, 0, 17, 0.36),
        sCurl = new Spring(0, 0, 20, 0.5),
        sCock = new Spring(0, 0, 20, 0.45),
        sLift = new Spring(0, 0, 13, 0.5),
        beat: { at: number; fn: () => void }[] = [];
    let hand: ReturnType<typeof pointingHand>,
        now = 0,
        wag = 0,
        twirl = false,
        won = false;
    const later = (s: number, fn: () => void) => void beat.push({ at: now + s, fn }),
        // "You. Come here."
        beckon = (from: number, times = 2) => {
            for (let i = 0; i < times; i++) {
                later(from + i * 0.36, () => (sCurl.to = 1));
                later(from + i * 0.36 + 0.17, () => (sCurl.to = 0));
            }
        };
    return {
        name: "finger",
        style: "point",
        verb: "move the finger",
        carrier,
        init({ stage }, show) {
            const { scene, renderer, quality } = stage;
            stage.bloom.intensity = 0.35;
            stage.tone.mode = ToneMappingMode.NEUTRAL;
            scene.background = new Color("#a88a66");
            scene.environment = new PMREMGenerator(renderer).fromScene(
                new RoomEnvironment(),
                0.04
            ).texture;
            scene.environmentIntensity = 0.35;
            const sun = new DirectionalLight("#fff0d6", 2.4);
            sun.position.set(-4, 12, 5);
            sun.castShadow = true;
            sun.shadow.mapSize.setScalar(quality === "low" ? 1024 : 2048);
            Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 });
            sun.shadow.radius = 5;
            sun.shadow.normalBias = 0.03;
            const floor = new Mesh(
                    new CircleGeometry(120, 48).rotateX(-Math.PI / 2),
                    new MeshStandardMaterial({ color: "#d3b48c", roughness: 1 })
                ),
                wood = new MeshStandardMaterial({ color: "#7c4a26", roughness: 0.5, side: DoubleSide }),
                brass = new MeshStandardMaterial({ color: "#d9a441", metalness: 1, roughness: 0.28 }),
                table = new Mesh(new CylinderGeometry(TABLE.radius, TABLE.radius * 0.97, 0.5, 96), [
                    wood,
                    new MeshStandardMaterial({ color: "#1f3f5c", roughness: 0.85 }),
                    wood
                ]),
                rim = new Mesh(
                    new LatheGeometry(
                        [
                            [TABLE.radius - 0.42, -0.02],
                            [TABLE.radius - 0.38, 0.1],
                            [TABLE.radius + 0.08, 0.12],
                            [TABLE.radius + 0.18, 0.02],
                            [TABLE.radius + 0.06, -0.55]
                        ].map(([x, y]) => new Vector2(x, y)),
                        96
                    ),
                    wood
                ),
                post = new Mesh(
                    new LatheGeometry(
                        [
                            [0.95, 0],
                            [0.9, 0.09],
                            [0.42, 0.2],
                            [0.2, 0.4],
                            [0.17, 1.3],
                            [0.3, 1.42],
                            [0.3, 1.56],
                            [0, 1.6]
                        ].map(([x, y]) => new Vector2(x, y)),
                        40
                    ),
                    brass
                );
            floor.position.y = -2.2;
            table.position.y = -0.25;
            for (const m of [floor, table, rim]) m.receiveShadow = true;
            post.castShadow = table.castShadow = true;
            hand = pointingHand(quality === "low");
            hand.object.scale.setScalar(1.45);
            hand.object.position.x = 0.55;
            roll.add(hand.object);
            pitch.add(roll);
            yaw.add(pitch);
            scene.add(new AmbientLight("#fff0dc", 0.5), sun, floor, table, rim, post, yaw, carrier);
            show.turner.stiff = 21;
            show.turner.damp = 0.42;
        },
        pace: s => ({ ms: (s.mix.duel > 0.5 ? 380 : 320) - 80 * s.mix.heat, feel: "drive" }),
        async pick(id, others, s) {
            // "Maybe ... you? No. YOU."
            const decoy = others[Math.floor(Math.random() * others.length)];
            if (decoy) {
                await s.turner.turnTo(decoy, { ms: 220, dir: 0 });
                wag = 0.24;
                await s.ctx.clock.wait(240);
            }
            sPoke.to = -0.9;
            sound.whoosh(0.5);
            await s.turner.turnTo(id, { ms: decoy ? 260 : 420, dir: 0 });
        },
        shot(f, a, s) {
            const c = lean(f, a, s.still);
            if (f === "mine") c.pos.set(0, 7.2, 12.2);
            return c;
        },
        land(_id, chosen, s) {
            won = s.view.phase === "over";
            sPoke.to = 0;
            if (won) return;
            sPoke.v += chosen ? 34 : 9;
            if (chosen) sPitch.v += 4;
            if (s.duel) {
                // Bang.
                later(0.05, () => {
                    sPitch.v += 8;
                    sCock.v -= 16;
                });
            } else if (chosen) beckon(0.45);
        },
        skip() {
            wag = 0.3;
            sound.click();
        },
        async owed(s) {
            // Stirs the air backwards: drah owe.
            twirl = true;
            if (s.seats.has(s.view.turn))
                await s.turner.turnTo(s.view.turn, { ms: 950, laps: 1, dir: -1, feel: "glide" });
            twirl = false;
        },
        nag: () => beckon(0, 3),
        sync(s) {
            beat.length = 0;
            won = s.view.phase === "over";
            twirl = false;
            wag = 0;
            for (const x of [sPoke, sCurl, sLift]) x.set(0);
        },
        update(dt, t, _ctx, s) {
            now = t;
            for (const b of [...beat])
                if (b.at <= t) {
                    beat.splice(beat.indexOf(b), 1);
                    b.fn();
                }
            const T = s.turner,
                m = s.mix,
                lobby = s.view.phase === "lobby";
            wag = Math.max(0, wag - dt);
            carrier.rotation.y = -T.angle;
            yaw.rotation.y = -T.angle + (wag > 0 ? Math.sin(wag * 42) * 0.2 : 0);
            // At others it points across the table. At me it points out of the screen.
            const mine = m.mine * (1 - m.choose) * (1 - m.duel);
            sPitch.to =
                lobby || won
                    ? 0.15
                    : twirl
                      ? 0.55
                      : -0.12 +
                        0.1 * mine +
                        0.75 * m.rolling +
                        Math.min(0.3, Math.abs(T.speed) * 0.03) -
                        (m.heat > 0.6 && !s.still ? Math.sin(t * 38) * 0.012 * m.heat : 0);
            sRoll.to = won ? 1.45 : 0.3 + 1.2 * m.duel;
            sCock.to = won || m.duel > 0.5 ? 1 : 0.1;
            if (won) sCurl.to = 1.75;
            else if (lobby) sCurl.to = 0;
            sLift.to = 0.2 * mine + 0.35 * m.rolling + (won ? 0.5 : 0);
            pitch.rotation.z = sPitch.update(dt);
            roll.rotation.x = sRoll.update(dt);
            roll.position.x = sPoke.update(dt) + 0.75 * mine;
            roll.scale.setScalar(1 + 0.14 * mine);
            hand.curl(Math.max(-0.12, sCurl.update(dt)));
            hand.cock(sCock.update(dt));
            yaw.position.y = 2.05 + sLift.update(dt);
        }
    };
};
