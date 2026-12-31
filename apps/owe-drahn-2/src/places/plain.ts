/** The smallest possible place. It stands in when a real one cannot be loaded, and shows how one is made. */
import {
    CircleGeometry,
    Color,
    CylinderGeometry,
    Group,
    HemisphereLight,
    InstancedMesh,
    Mesh,
    MeshStandardMaterial,
    SpotLight
} from "three";
import { MAX_PLAYERS } from "../game/engine.ts";
import { fromAbove, planar } from "./kit.ts";
import type { Look, Mood, Place, Site } from "./place.ts";
import { ember, numerals, slot } from "./ring.ts";

export default function plain(): Place {
    const root = new Group(),
        look: Look = {
            background: new Color("#1b1712"),
            fog: null,
            environment: null
        },
        // Drawn with canvas as seen from above: the middle is the middle of the table, down is towards the player.
        top = () =>
            fromAbove(1024, g => {
                const C = 512,
                    U = 1024 / 10;
                g.fillStyle = "#a9794a";
                g.fillRect(0, 0, 1024, 1024);
                for (let n = 0; n <= 15; n++) {
                    slot(g, n, C, U, 0.03);
                    g.fillStyle = n > 9 ? "#8a2416" : "#b98a58";
                    g.fill();
                }
                g.fillStyle = "#1d120a";
                numerals(g, C, U, px => `900 ${px}px Georgia, serif`, 0, 9);
                g.fillStyle = "#f3e2bd";
                numerals(g, C, U, px => `900 ${px}px Georgia, serif`, 10, 15);
            }),
        glow = ember({ low: "#ff8f29", high: "#ff331a" }),
        spot = new SpotLight("#ffd2a0", 0, 0, 0.8, 0.5, 2),
        sky = new HemisphereLight("#c9b79b", "#3a2616", 1);
    return {
        root,
        look,
        seats: [
            new InstancedMesh(
                new CylinderGeometry(0.6, 0.55, 0.16, 20).translate(0, -0.08, 0),
                new MeshStandardMaterial({ color: "#8a6844", roughness: 0.8 }),
                MAX_PLAYERS
            )
        ],
        build(_site: Site) {
            const table = new Mesh(
                    planar(new CircleGeometry(4.95, 64).rotateX(-Math.PI / 2), 5),
                    new MeshStandardMaterial({ map: top(), roughness: 0.7 })
                ),
                side = new Mesh(
                    new CylinderGeometry(4.95, 4.7, 0.5, 64, 1, true).translate(0, -0.25, 0),
                    new MeshStandardMaterial({ color: "#6d4a2b", roughness: 0.8 })
                );
            table.receiveShadow = true;
            spot.position.set(0, 10, 1);
            spot.castShadow = true;
            spot.shadow.mapSize.set(1024, 1024);
            root.add(table, side, glow.mesh, spot, spot.target, sky);
        },
        update(_dt: number, t: number, m: Mood) {
            glow.count(m.count);
            glow.live(m.power, t);
            spot.intensity = 420 * m.power;
            sky.intensity = 0.9 - 0.5 * m.dark;
        }
    };
}
