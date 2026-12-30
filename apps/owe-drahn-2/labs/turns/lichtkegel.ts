import {
    AdditiveBlending,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DoubleSide,
    Group,
    HemisphereLight,
    LatheGeometry,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PointLight,
    ShaderMaterial,
    SphereGeometry,
    SpotLight,
    Vector2,
    Vector3
} from "three";
import { ToneMappingMode } from "postprocessing";
import { TABLE } from "../../src/stage/stage.ts";
import { Spring } from "./pawns.ts";
import { dirOf } from "./seats.ts";
import { lean, type Take } from "./show.ts";
import { sound } from "./sound.ts";

/** Where the cord is screwed into the ceiling. */
const HOOK = new Vector3(0, 13, 0);

/** Light is the turn. One tin lamp on a long cord; whoever sits in it has to play, the rest are eyes in the dark. */
export const lichtkegel = (): Take => {
    const lamp = new Group(),
        cord = new Mesh(
            new CylinderGeometry(0.025, 0.025, 1, 6),
            new MeshStandardMaterial({ color: "#0c0a08", roughness: 1 })
        ),
        spot = new SpotLight("#ffd9a0", 0, 26, 0.5, 0.45, 1.1),
        spill = new PointLight("#ffc98a", 0, 7, 1.4),
        reach = new Spring(0, 0, 15, 0.32),
        drop = new Spring(4.7, 4.7, 9, 0.5),
        wide = new Spring(0.5, 0.5, 12, 0.6),
        glow = { value: 1 },
        warm = new Color("#ffd39a"),
        hard = new Color("#fff4dc"),
        head = new Vector3(),
        aimAt = new Vector3(),
        axis = new Vector3(),
        up = new Vector3(0, 1, 0);
    let beam: Mesh<CylinderGeometry, ShaderMaterial>,
        bulb: MeshBasicMaterial,
        flick = 0,
        wasFast = false;
    return {
        name: "lichtkegel",
        style: "point",
        verb: "aim the lamp",
        init({ stage }, show) {
            const { scene, quality } = stage;
            stage.tone.mode = ToneMappingMode.NEUTRAL;
            scene.background = new Color("#0d0907");
            // Just enough to know where everybody sits.
            scene.add(new HemisphereLight("#a78a78", "#20130d", 0.75));
            const table = new Mesh(new CylinderGeometry(TABLE.radius, TABLE.radius * 0.97, 0.5, 96), [
                new MeshStandardMaterial({ color: "#3b2013", roughness: 0.6 }),
                new MeshStandardMaterial({ color: "#2c6446", roughness: 0.95 }),
                new MeshStandardMaterial({ color: "#20120b" })
            ]);
            table.position.y = -0.25;
            table.receiveShadow = true;
            const rim = new Mesh(
                new LatheGeometry(
                    [
                        [TABLE.radius - 0.35, 0],
                        [TABLE.radius - 0.32, 0.06],
                        [TABLE.radius + 0.1, 0.06],
                        [TABLE.radius + 0.18, -0.05],
                        [TABLE.radius + 0.14, -0.5]
                    ].map(([x, y]) => new Vector2(x, y)),
                    96
                ),
                new MeshStandardMaterial({ color: "#5a3119", roughness: 0.45, side: DoubleSide })
            );
            rim.receiveShadow = true;
            const floor = new Mesh(
                new CircleGeometry(120, 48).rotateX(-Math.PI / 2),
                new MeshStandardMaterial({ color: "#4a3222", roughness: 1 })
            );
            floor.position.y = -2.4;
            floor.receiveShadow = true;

            const shade = new Mesh(
                    new LatheGeometry(
                        [
                            [0.14, 1.0],
                            [0.2, 0.86],
                            [0.26, 0.62],
                            [0.62, 0.34],
                            [1.0, 0],
                            [1.05, -0.06]
                        ].map(([x, y]) => new Vector2(x, y)),
                        48
                    ),
                    new MeshStandardMaterial({ color: "#1f5a48", roughness: 0.3, side: DoubleSide })
                ),
                inside = new Mesh(
                    new CylinderGeometry(0.3, 0.97, 0.5, 40, 1, true).translate(0, 0.24, 0),
                    (bulb = new MeshBasicMaterial({ color: "#ffe6bd", side: DoubleSide }))
                ),
                pear = new Mesh(new SphereGeometry(0.26, 20, 14), bulb);
            pear.position.y = 0.12;
            const len = 9,
                fat = 4.4;
            beam = new Mesh(
                new CylinderGeometry(0.95, fat, len, 64, 1, true).translate(0, -len / 2, 0),
                new ShaderMaterial({
                    transparent: true,
                    depthWrite: false,
                    side: DoubleSide,
                    blending: AdditiveBlending,
                    uniforms: { uGlow: glow, uTint: { value: spot.color } },
                    vertexShader: `varying float vDown; varying vec3 vN; varying vec3 vV;
                        void main(){ vDown = 1. - uv.y; vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.); vV = -p.xyz; gl_Position = projectionMatrix * p; }`,
                    fragmentShader: `uniform float uGlow; uniform vec3 uTint; varying float vDown; varying vec3 vN; varying vec3 vV;
                        void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); float d = pow(1. - vDown, 1.9);
                        gl_FragColor = vec4(uTint * f * d * uGlow * .11, 1.); }`
                })
            );
            beam.frustumCulled = false;
            lamp.add(shade, inside, pear, beam);
            shade.castShadow = false;
            spot.castShadow = true;
            spot.shadow.mapSize.setScalar(quality === "low" ? 512 : 1024);
            spot.shadow.bias = -0.0004;
            spot.shadow.normalBias = 0.03;
            spot.shadow.camera.near = 1.2;
            lamp.scale.setScalar(0.82);
            scene.add(table, rim, floor, lamp, cord, spot, spot.target, spill);
            show.turner.stiff = 15;
            show.turner.damp = 0.34;
            stage.bloom.intensity = 0.9;
        },
        pace: s => ({ ms: 330 - 60 * s.mix.heat, feel: "drive" }),
        async pick(id, others, s) {
            // The lamp looks at somebody else first. Relief, then no.
            const decoy = others[Math.floor(Math.random() * others.length)];
            if (decoy) {
                await s.turner.turnTo(decoy, { ms: 260, dir: 0 });
                await s.ctx.clock.wait(260);
            }
            await s.turner.turnTo(id, { ms: decoy ? 230 : 420, dir: 0 });
        },
        shot(f, a, s) {
            // A bit further back: the lamp belongs in the picture.
            const c = lean(f, a, s.still);
            c.look.z -= 0.5;
            c.pos.y += 0.9;
            c.pos.z += 0.5;
            return c;
        },
        land(_id, chosen, s) {
            sound.creak();
            if (chosen) drop.v = -9;
            else reach.v += 0.5;
            if (chosen && !s.still) flick = 0.5;
        },
        skip(_id, s) {
            if (!s.still) flick = 0.3;
            sound.click();
        },
        async owed(s) {
            // Pulled right down to the table and let go again.
            drop.v = -14;
            sound.creak(0.2);
            await s.ctx.clock.wait(700);
        },
        nag() {
            reach.v = 4;
            sound.creak(0.2);
        },
        sync(s) {
            reach.set(s.view.phase === "lobby" ? 0.2 : 1);
            wide.set(0.5);
        },
        update(dt, _t, _ctx, s) {
            const T = s.turner,
                v = s.view,
                m = s.mix,
                on = v.phase !== "lobby";
            // Not a pointer on a dial but a weight on a string: it cuts across the middle when it has far to go.
            const fast = Math.min(1, Math.abs(T.speed) / 12);
            if (fast > 0.5 && !wasFast) sound.whoosh(0.25);
            wasFast = fast > 0.5;
            // While the die is out it hangs straighter, so the middle can be read.
            reach.to = on ? 1 - fast * 0.45 - 0.72 * m.rolling : 0.15;
            reach.update(dt);
            drop.to = on ? 5 - 0.5 * m.duel : 5.6;
            drop.update(dt);
            wide.to = on ? (m.duel > 0.5 ? 0.42 : 0.5) - 0.06 * m.strike : 0.8;
            wide.update(dt);
            const d = dirOf(T.angle);
            head.copy(d)
                .multiplyScalar(1.15 * reach.x)
                .setY(Math.max(2.4, drop.x));
            aimAt
                .copy(d)
                .multiplyScalar((on ? 4.8 : 0) * Math.min(1.25, reach.x))
                .setY(0);
            lamp.position.copy(head);
            axis.copy(head).sub(aimAt).normalize();
            lamp.quaternion.setFromUnitVectors(up, axis);
            const spread = (Math.tan(wide.x) * 9) / 4.4;
            beam.scale.set(spread, 1, spread);
            const top = head.clone().addScaledVector(axis, 0.8);
            cord.position.copy(top).add(HOOK).multiplyScalar(0.5);
            axis.copy(HOOK).sub(top);
            cord.scale.y = axis.length();
            cord.quaternion.setFromUnitVectors(up, axis.normalize());
            spot.position.copy(head);
            spot.target.position.copy(aimAt);
            spot.angle = wide.x;
            // A loose contact. Slow enough to be kind to eyes.
            flick = Math.max(0, flick - dt);
            const dip = flick > 0 ? 1 - 0.75 * Math.sin(Math.min(1, flick / 0.3) * Math.PI) : 1;
            spot.color.copy(warm).lerp(hard, Math.max(m.strike, m.duel * 0.4));
            spot.intensity = (74 + 55 * m.strike) * dip;
            spill.position.copy(head).addScaledVector(axis, 0);
            spill.intensity = (10 + 14 * m.rolling) * dip;
            glow.value = (1 + 0.9 * m.strike) * dip;
            bulb.color.set("#ffe6bd").multiplyScalar(1.4 * dip);
        }
    };
};
