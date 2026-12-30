/** Everyone's seat is marked by the beer mat they picked in the lobby. It looks at you, and it falls over when they do. */
import {
    BoxGeometry,
    CanvasTexture,
    Color,
    Group,
    Mesh,
    MeshStandardMaterial,
    SRGBColorSpace,
    type Texture
} from "three";
import type { Act, Ctx, View } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import { lookColour } from "../drumherum/faces.tsx";
import { faceSvg } from "./face-svg.tsx";

const W = 1.75,
    PX = 384;
interface Mat {
    g: Group;
    card: Mesh;
    front: MeshStandardMaterial;
    look: number;
    dead: boolean;
    /** 0 = on the stool, 1 = up and forward: it is their turn. */ up: number;
    /** 0 = standing, 1 = flat on its back. */ fall: number;
}
const loaded = new Map<string, Promise<Texture>>();
/** A printed mat, slightly worn, with the face in the middle. */
function print(look: number, dead: boolean) {
    const key = `${look}${dead}`;
    let t = loaded.get(key);
    if (!t)
        loaded.set(
            key,
            (t = new Promise(done => {
                const c = document.createElement("canvas"),
                    img = new Image();
                c.width = c.height = PX;
                const g = c.getContext("2d")!,
                    tex = new CanvasTexture(c);
                tex.colorSpace = SRGBColorSpace;
                tex.anisotropy = 4;
                const paint = () => {
                    g.fillStyle = "#e9dcc0";
                    g.fillRect(0, 0, PX, PX);
                    g.fillStyle = dead ? "#8d867a" : lookColour(look);
                    g.beginPath();
                    g.roundRect(PX * 0.05, PX * 0.05, PX * 0.9, PX * 0.9, PX * 0.09);
                    g.fill();
                    if (img.complete && img.naturalWidth)
                        g.drawImage(img, PX * 0.1, PX * 0.09, PX * 0.8, PX * 0.8);
                    // Fifty evenings of wet glasses.
                    g.strokeStyle = "rgba(60,30,10,.16)";
                    g.lineWidth = PX * 0.022;
                    g.beginPath();
                    g.arc(PX * (0.38 + (look % 3) * 0.12), PX * 0.6, PX * 0.31, look, look + 4.6);
                    g.stroke();
                    tex.needsUpdate = true;
                    done(tex);
                };
                img.onload = img.onerror = paint;
                img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(faceSvg(look, dead))}`;
            }))
        );
    return t;
}

export function mats(): Act {
    const all = new Map<string, Mat>(),
        paper = new MeshStandardMaterial({ color: "#cbb893", roughness: 0.95 }),
        warm = new Color("#ffb060");
    const dress = (m: Mat, look: number, dead: boolean) => {
        m.look = look;
        m.dead = dead;
        void print(look, dead).then(t => {
            if (m.look !== look || m.dead !== dead) return;
            m.front.map = m.front.emissiveMap = t;
            m.front.needsUpdate = true;
        });
    };
    const place = (v: View, ctx: Ctx, snap: boolean) => {
        for (const [id, m] of all)
            if (!v.players.some(p => p.id === id)) {
                m.g.removeFromParent();
                m.front.dispose();
                all.delete(id);
            }
        for (const p of v.players) {
            let m = all.get(p.id);
            if (!m) {
                const front = new MeshStandardMaterial({
                        color: "#ffffff",
                        roughness: 0.8,
                        emissive: warm,
                        emissiveIntensity: 0
                    }),
                    card = new Mesh(new BoxGeometry(W, W, 0.09), [
                        paper,
                        paper,
                        paper,
                        paper,
                        front,
                        paper
                    ]);
                card.castShadow = card.receiveShadow = true;
                card.position.y = W / 2;
                const g = new Group();
                g.add(card);
                m = { g, card, front, look: -1, dead: false, up: 0, fall: p.lives ? 0 : 1 };
                all.set(p.id, m);
                ctx.stage.scene.add(g);
            }
            const dead = !p.lives;
            if (m.look !== p.look || (snap && m.dead !== dead)) dress(m, p.look, dead);
            if (snap) m.fall = dead ? 1 : 0;
        }
    };
    const redo = (_: unknown, ctx: Ctx) => place(ctx.view(), ctx, false);
    return {
        name: "mats",
        sync: (v, ctx) => place(v, ctx, true),
        on: {
            joined: redo,
            left: redo,
            started: (_, ctx) => {
                for (const m of all.values()) m.fall = 0;
                place(ctx.view(), ctx, true);
            },
            reset: (_, ctx) => place(ctx.view(), ctx, true),
            async died(e, ctx) {
                const m = all.get(e.id);
                if (!m) return;
                await ctx.clock.wait(520);
                // Over it goes, with one bounce.
                await ctx.clock.tween(620, k => (m.fall = k), ease.bounce);
                dress(m, m.look, true);
            }
        },
        update(dt, t, ctx) {
            const v = ctx.view(),
                n = v.players.length,
                size = n > 8 ? 0.64 : n > 6 ? 0.78 : n > 4 ? 0.9 : 1,
                cam = ctx.stage.camera.position;
            for (const [id, m] of all) {
                const s = ctx.seat(id),
                    mine = v.turn === id && v.phase === "playing",
                    won = v.phase === "over" && v.winner === id;
                m.up += ((mine || won ? 1 : 0) - m.up) * Math.min(1, dt * 7);
                m.g.scale.setScalar(size);
                m.g.position
                    .copy(s.pos)
                    .addScaledVector(s.inward, m.up * 0.35)
                    .setY(-0.8 + m.up * 0.42);
                // Turned towards the table, but mostly towards whoever is looking.
                const home = Math.atan2(s.inward.x, s.inward.z),
                    look = Math.atan2(cam.x - s.pos.x, cam.z - s.pos.z);
                let d = look - home;
                d = Math.atan2(Math.sin(d), Math.cos(d));
                // Whoever sits with their back to us turns all the way round.
                m.g.rotation.set(0, home + d * (Math.abs(d) > 2.4 ? 1 : 0.82), 0);
                // Leaning back a little, like a card against a glass. The nervous ones shiver.
                const fear = mine && v.total > 12 ? Math.sin(t * 38) * 0.012 * (v.total - 12) : 0;
                m.card.rotation.set(
                    -0.24 - m.fall * 1.28,
                    0,
                    fear * (1 - m.fall) + m.fall * (0.5 - (m.look % 3) * 0.5)
                );
                m.card.position.y = (W / 2) * Math.cos(m.fall * 1.45) + 0.05 - m.fall * 0.12;
                m.front.emissiveIntensity = m.dead ? 0 : 0.05 + m.up * 0.3;
            }
        }
    };
}
