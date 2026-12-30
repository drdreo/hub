/** Deliberately plain stand-ins. Each lab swaps out the one it is about and leaves the others alone. */
import {
    AmbientLight,
    BoxGeometry,
    CanvasTexture,
    CapsuleGeometry,
    Color,
    CylinderGeometry,
    DirectionalLight,
    Euler,
    Mesh,
    MeshStandardMaterial,
    Quaternion,
    SRGBColorSpace,
    Vector3
} from "three";
import type { Act } from "../../stage/act.ts";
import { ease } from "../../stage/clock.ts";
import { TABLE } from "../../stage/stage.ts";

export const LOOKS = [
    "#ff5a3c",
    "#2fb8ff",
    "#ffc02e",
    "#7b5cff",
    "#27c98a",
    "#ff6fae",
    "#f4f0e6",
    "#a3632f"
];

export const baseWorld = (): Act => ({
    name: "base-world",
    init({ stage: { scene } }) {
        scene.background = new Color("#23262d");
        const sun = new DirectionalLight("#fff", 2.6);
        sun.position.set(4, 10, 5);
        sun.castShadow = true;
        sun.shadow.mapSize.set(1024, 1024);
        Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
        const table = new Mesh(
            new CylinderGeometry(TABLE.radius, TABLE.radius, 0.5, 64),
            new MeshStandardMaterial({ color: "#3a4150", roughness: 0.9 })
        );
        table.position.y = -0.25;
        table.receiveShadow = true;
        scene.add(new AmbientLight("#fff", 1), sun, table);
    }
});

/** Rotation that puts `die` on top. Faces: +x 1, -x 6, +y 2, -y 5, +z 3, -z 4. */
export const faceUp = (die: number) =>
    new Quaternion().setFromEuler(
        {
            1: new Euler(0, 0, Math.PI / 2),
            6: new Euler(0, 0, -Math.PI / 2),
            2: new Euler(),
            5: new Euler(Math.PI, 0, 0),
            3: new Euler(-Math.PI / 2, 0, 0),
            4: new Euler(Math.PI / 2, 0, 0)
        }[die]!
    );
const PIPS: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 3, 6, 2, 5, 8]
};

export const baseDice = (): Act => {
    let die: Mesh;
    return {
        name: "base-dice",
        init(ctx) {
            const mats = [1, 6, 2, 5, 3, 4].map(n => {
                const c = Object.assign(document.createElement("canvas"), { width: 128, height: 128 }),
                    g = c.getContext("2d")!;
                g.fillStyle = "#f6f2e8";
                g.fillRect(0, 0, 128, 128);
                g.fillStyle = n === 3 ? "#27c98a" : "#1b1d22";
                for (const p of PIPS[n]!) {
                    g.beginPath();
                    g.arc(30 + (p % 3) * 34, 30 + Math.floor(p / 3) * 34, 12, 0, 7);
                    g.fill();
                }
                const map = new CanvasTexture(c);
                map.colorSpace = SRGBColorSpace;
                return new MeshStandardMaterial({ map, roughness: 0.4 });
            });
            die = new Mesh(new BoxGeometry(TABLE.dieSize, TABLE.dieSize, TABLE.dieSize), mats);
            die.castShadow = true;
            die.position.set(0, TABLE.dieSize / 2, 0);
            ctx.stage.scene.add(die);
            ctx.shared.die = die;
        },
        on: {
            async rolled(e, ctx) {
                const from = ctx.seat(e.id).pos.clone().multiplyScalar(0.7),
                    q0 = die.quaternion.clone(),
                    q1 = faceUp(e.die);
                const axis = new Vector3(1, e.throw.spin, 0.4).normalize(),
                    spin = new Quaternion(),
                    to = new Vector3(0, TABLE.dieSize / 2, 0);
                await ctx.clock.tween(
                    1100,
                    k => {
                        die.position.lerpVectors(from, to, k);
                        die.position.y =
                            TABLE.dieSize / 2 + Math.abs(Math.sin(k * Math.PI * 2.5)) * 2.2 * (1 - k);
                        die.quaternion
                            .slerpQuaternions(q0, q1, k)
                            .premultiply(spin.setFromAxisAngle(axis, (1 - k) * 18));
                    },
                    ease.out
                );
            }
        }
    };
};

export const baseSeats = (): Act => {
    const pawns = new Map<string, Mesh<CapsuleGeometry, MeshStandardMaterial>>();
    const place: NonNullable<Act["sync"]> = (view, ctx) => {
        for (const [id, m] of pawns)
            if (!view.players.some(p => p.id === id)) {
                m.removeFromParent();
                pawns.delete(id);
            }
        for (const p of view.players) {
            let m = pawns.get(p.id);
            if (!m) {
                m = new Mesh(
                    new CapsuleGeometry(0.45, 0.7),
                    new MeshStandardMaterial({ color: LOOKS[p.look % LOOKS.length] })
                );
                m.castShadow = true;
                pawns.set(p.id, m);
                ctx.stage.scene.add(m);
            }
            m.position.copy(ctx.seat(p.id).pos);
            m.rotation.z = p.lives > 0 ? 0 : Math.PI / 2;
        }
    };
    const redo = (_: unknown, ctx: Parameters<NonNullable<Act["sync"]>>[1]) => place(ctx.view(), ctx);
    return {
        name: "base-seats",
        sync: place,
        on: { joined: redo, left: redo, started: redo, died: redo, reset: redo },
        update(_dt, t, ctx) {
            for (const [id, m] of pawns)
                m.position.y = ctx.view().turn === id ? Math.abs(Math.sin(t * 5)) * 0.35 : 0;
        }
    };
};
