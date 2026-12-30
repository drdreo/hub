import {
    AmbientLight,
    CanvasTexture,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DirectionalLight,
    Group,
    InstancedMesh,
    LatheGeometry,
    Matrix4,
    Mesh,
    MeshStandardMaterial,
    PMREMGenerator,
    SRGBColorSpace,
    Vector2
} from "three";
import { ToneMappingMode } from "postprocessing";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { LOOKS } from "../../src/acts/base/index.ts";
import { Spring } from "./pawns.ts";
import { dirOf, TAU } from "./seats.ts";
import { lean, type Take } from "./show.ts";
import { sound } from "./sound.ts";

const PINS = 24,
    R = 4.55;

function paintPlate(font: string) {
    const S = 2048,
        c = Object.assign(document.createElement("canvas"), { width: S, height: S }),
        g = c.getContext("2d")!,
        u = S / 2 / R;
    g.fillStyle = "#22342e";
    g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2);
    g.strokeStyle = "#e9dcbd";
    // Spokes, so the eye can read the speed.
    for (let i = 0; i < PINS; i++) {
        g.save();
        g.rotate(((i + 0.5) / PINS) * TAU);
        g.globalAlpha = 0.5;
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(1.35 * u, 0);
        g.lineTo(3.66 * u, 0);
        g.stroke();
        g.restore();
    }
    for (const [r, w] of [
        [1.3, 6],
        [3.7, 6],
        [4.36, 9]
    ] as const) {
        g.lineWidth = w;
        g.beginPath();
        g.arc(0, 0, r * u, 0, TAU);
        g.stroke();
    }
    g.fillStyle = "#e9dcbd";
    g.font = `800 ${0.5 * u}px ${font}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    const text = "OWE DRAHN  ·  OWE DRAHN  ·  OWE DRAHN  ·  OWE DRAHN  ·  ";
    for (let i = 0; i < text.length; i++) {
        g.save();
        g.rotate((i / text.length) * TAU);
        g.translate(0, -4.02 * u);
        g.fillText(text[i]!, 0, 0);
        g.restore();
    }
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
}

/** The table is the turn indicator: one heavy plate, and the painted slice belongs to whoever is up. */
export const drehtisch = (): Take & { plate: Group } => {
    const plate = new Group(),
        tiltBox = new Group(),
        tx = new Spring(0, 0, 13, 0.4),
        tz = new Spring(0, 0, 13, 0.4),
        drop = new Spring(0, 0, 22, 0.35),
        slice = { value: 0.5 },
        size = new Spring(0.5, 0.5, 12, 0.6),
        tint = new Color("#e9dcbd"),
        want = new Color();
    let paint: MeshStandardMaterial,
        lastPin = 0,
        rock = 0;
    return {
        name: "drehtisch",
        style: "turn",
        verb: "spin the table",
        plate,
        async init({ stage, shared }) {
            const { scene, renderer, quality } = stage;
            scene.background = new Color("#b88b4a");
            stage.bloom.intensity = 0.35;
            stage.tone.mode = ToneMappingMode.NEUTRAL;
            const pm = new PMREMGenerator(renderer);
            scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
            scene.environmentIntensity = 0.35;
            const sun = new DirectionalLight("#ffefd2", 2.3);
            sun.position.set(-5, 11, 4);
            sun.castShadow = true;
            sun.shadow.mapSize.setScalar(quality === "low" ? 1024 : 2048);
            Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 });
            sun.shadow.radius = 5;
            sun.shadow.normalBias = 0.03;
            scene.add(new AmbientLight("#ffe9c9", 0.45), sun);

            const font = '"Bricolage Grotesque"';
            await Promise.race([
                document.fonts.load(`800 80px ${font}`),
                new Promise(r => setTimeout(r, 1800))
            ]);
            const wood = new MeshStandardMaterial({ color: "#5b3420", roughness: 0.5 }),
                brass = new MeshStandardMaterial({ color: "#d9a441", metalness: 1, roughness: 0.28 });
            // The frame stands still. That's what makes the plate read as turning.
            const frame = new Mesh(
                new LatheGeometry(
                    [
                        [4.72, -0.5],
                        [4.72, 0.06],
                        [4.8, 0.14],
                        [5.25, 0.14],
                        [5.4, 0.02],
                        [5.4, -0.42],
                        [5.1, -0.75],
                        [0, -0.75]
                    ].map(([x, y]) => new Vector2(x, y)),
                    96
                ),
                wood
            );
            frame.castShadow = frame.receiveShadow = true;
            const floor = new Mesh(
                new CircleGeometry(120, 48).rotateX(-Math.PI / 2),
                new MeshStandardMaterial({ color: "#c99a55", roughness: 1 })
            );
            floor.position.y = -2.2;
            floor.receiveShadow = true;
            const disc = new Mesh(new CylinderGeometry(R, R, 0.3, 96), [
                new MeshStandardMaterial({ color: "#1a2824", roughness: 0.7 }),
                new MeshStandardMaterial({ map: paintPlate(font), roughness: 0.62 }),
                wood
            ]);
            // Cylinder caps map +X to the top of the canvas; no matter, the print is the same all the way round.
            disc.position.y = -0.15;
            disc.receiveShadow = true;
            paint = new MeshStandardMaterial({ roughness: 0.55 });
            paint.onBeforeCompile = s => {
                s.uniforms.uSlice = slice;
                s.vertexShader = s.vertexShader
                    .replace("#include <common>", "#include <common>\nvarying vec2 vAt;")
                    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position.xz;");
                s.fragmentShader = s.fragmentShader
                    .replace(
                        "#include <common>",
                        "#include <common>\nvarying vec2 vAt; uniform float uSlice;"
                    )
                    .replace(
                        "#include <clipping_planes_fragment>",
                        `#include <clipping_planes_fragment>
                        float edge = (uSlice - abs(atan(vAt.y, vAt.x))) * length(vAt);
                        if (edge < 0. || length(vAt) < 1.3) discard;`
                    )
                    .replace(
                        "#include <color_fragment>",
                        `#include <color_fragment>
                        if (edge < .13 && edge > .05) diffuseColor.rgb = vec3(.02, .035, .03);`
                    );
            };
            const wedge = new Mesh(new CircleGeometry(3.7, 128).rotateX(-Math.PI / 2), paint);
            wedge.position.y = 0.012;
            wedge.receiveShadow = true;
            const pins = new InstancedMesh(new CylinderGeometry(0.055, 0.07, 0.26, 12), brass, PINS),
                m = new Matrix4();
            for (let i = 0; i < PINS; i++)
                pins.setMatrixAt(i, m.setPosition(dirOf((i / PINS) * TAU, 4.42, 0.12)));
            pins.castShadow = true;
            // Everything gets thrown at this.
            const post = new Mesh(
                new LatheGeometry(
                    [
                        [1.1, 0],
                        [1.06, 0.1],
                        [0.62, 0.22],
                        [0.4, 0.5],
                        [0.36, 0.82],
                        [0.56, 1.0],
                        [0.6, 1.2],
                        [0.42, 1.4],
                        [0, 1.48]
                    ].map(([x, y]) => new Vector2(x, y)),
                    48
                ),
                brass
            );
            post.castShadow = true;
            plate.add(disc, wedge, pins, post);
            tiltBox.add(plate);
            scene.add(tiltBox, frame, floor);
            shared.plate = plate;
        },
        pace: s => ({ ms: 430 - 170 * s.mix.heat, feel: "drive" }),
        async pick(id, _others, s) {
            // One proper spin. Everybody gets to be scared.
            sound.whoosh(0.5);
            await s.turner.turnTo(id, { ms: 860, laps: 1, dir: 1, feel: "glide" });
        },
        shot(f, a, s) {
            const c = lean(f, a, s.still);
            if (f === "mine") c.pos.set(0, 8, 12.4);
            return c;
        },
        land(_id, hard) {
            drop.v = hard ? -3.4 : -1.1;
            if (hard) rock = 0.1;
        },
        async owed(s) {
            // Owe drahn: the whole table winds back one turn.
            if (s.seats.has(s.view.turn))
                await s.turner.turnTo(s.view.turn, { ms: 1000, laps: 1, dir: -1, feel: "glide" });
        },
        nag(s) {
            s.turner.kick(2.4);
            drop.v = -1.2;
        },
        sync(s) {
            const up = s.view.players.find(p => p.id === s.view.turn);
            tint.set(up ? LOOKS[up.look]! : "#e9dcbd");
            size.set(Math.min(Math.PI / 2, (TAU / Math.max(2, s.victims().length + 1)) * 0.4));
        },
        update(dt, _t, _ctx, s) {
            const T = s.turner,
                v = s.view,
                n = Math.max(
                    2,
                    v.phase === "lobby" ? v.players.length : v.players.filter(p => p.lives > 0).length
                );
            plate.rotation.y = -T.angle;
            // The fewer are left, the bigger the slice. In a duel it is half the table.
            size.to = n === 2 ? Math.PI / 2 : (TAU / n) * 0.4;
            slice.value = size.update(dt);
            const id = s.focus ?? v.turn ?? v.winner,
                who = v.players.find(p => p.id === id);
            want.set(who ? LOOKS[who.look]! : "#e9dcbd");
            tint.lerp(want, 1 - Math.exp(-dt * 11));
            paint.color.copy(tint);
            // The turn has weight: the plate dips towards whoever has it.
            rock *= Math.exp(-dt * 3);
            const d = dirOf(T.angle, v.phase === "playing" ? 0.035 + rock + 0.02 * s.mix.duel : 0);
            tx.to = d.z;
            tz.to = -d.x;
            tiltBox.rotation.set(tx.update(dt), 0, tz.update(dt));
            tiltBox.position.y = Math.min(0.02, drop.update(dt) * 0.4);
            const pin = Math.floor((T.angle / TAU) * PINS);
            if (pin !== lastPin) {
                lastPin = pin;
                sound.tick(Math.min(1, Math.abs(T.speed) / 9));
            }
        }
    };
};
