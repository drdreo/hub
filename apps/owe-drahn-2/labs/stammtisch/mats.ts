/** Everyone's seat is marked by the beer mat they picked in the lobby. It looks at you, and it falls over when they do. */
import {
    BoxGeometry,
    CanvasTexture,
    Color,
    Group,
    Mesh,
    MeshStandardMaterial,
    Quaternion,
    SRGBColorSpace,
    Vector3,
    type Texture
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { faceUp } from "../../src/acts/base/index.ts";
import type { Act, Ctx, View } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import { lookColour } from "../drumherum/faces.tsx";
import { STRIKES, strike } from "../dice/audio.ts";
import { seatSize } from "../stube/spindel.ts";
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
    /** The die that shows how many lives are left. It really gets turned. */ die: Mesh;
    lives: number;
    /** 0..1 while it is being turned. */ turn: number;
}
const DIE = 0.72,
    PIPS = ["", "4", "08", "048", "0268", "02468", "035268"];
/** Bone with ink pips: nobody mixes it up with the dark one in the cup. */
const lifeSides = () =>
    [1, 6, 2, 5, 3, 4].map(n => {
        const c = document.createElement("canvas"),
            g = c.getContext("2d")!;
        c.width = c.height = 128;
        g.fillStyle = "#f3e6c8";
        g.fillRect(0, 0, 128, 128);
        g.fillStyle = n === 1 ? "#b3200f" : "#1d1410";
        for (const i of PIPS[n]!) {
            g.beginPath();
            g.arc(32 + (+i % 3) * 32, 32 + Math.floor(+i / 3) * 32, n === 1 ? 19 : 13, 0, 7);
            g.fill();
        }
        const map = new CanvasTexture(c);
        map.colorSpace = SRGBColorSpace;
        return new MeshStandardMaterial({ map, roughness: 0.55 });
    });
const Q = new Quaternion(),
    OUT = new Vector3();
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
        warm = new Color("#ffb060"),
        cube = new RoundedBoxGeometry(DIE, DIE, DIE, 3, 0.11),
        sides = lifeSides();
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
                m.die.removeFromParent();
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
                const die = new Mesh(cube, sides);
                die.castShadow = die.receiveShadow = true;
                m = {
                    g,
                    card,
                    front,
                    look: -1,
                    dead: false,
                    up: 0,
                    fall: p.lives ? 0 : 1,
                    die,
                    lives: p.lives,
                    turn: 0
                };
                all.set(p.id, m);
                ctx.stage.scene.add(g, die);
            }
            const dead = !p.lives;
            if (m.look !== p.look || (snap && m.dead !== dead)) dress(m, p.look, dead);
            if (snap) {
                m.fall = dead ? 1 : 0;
                m.lives = p.lives;
                m.turn = 0;
            }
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
            async owed(e, ctx) {
                const m = all.get(e.id);
                if (!m) return;
                // Up, over by one face, and down on the wood. This is what the game is called after.
                await ctx.clock.wait(120);
                await ctx.clock.tween(620, k => (m.turn = k), ease.inOut);
                m.lives = e.lives;
                m.turn = 0;
                strike(STRIKES.wood, 0.7, ctx.seat(e.id).pos.x / 6);
                if (e.id === ctx.me()) navigator.vibrate?.(18);
            },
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
                size = seatSize(n),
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
                // My own die lies on the table in front of me, the others stand before their mats.
                const d3 = m.die,
                    own = id === ctx.me(),
                    k = own ? 1 : size;
                // In a crowd the name tags show the dice, large enough to read.
                d3.visible = m.lives > 0 && !m.dead && (own || n <= 10);
                d3.scale.setScalar(k * (own ? 1 : 1.1));
                if (own) d3.position.set(1.62, DIE / 2, 4.12);
                else
                    d3.position
                        .copy(s.pos)
                        .addScaledVector(OUT.copy(s.inward), 0.62 * size + m.up * 0.35)
                        .setY(-0.8 + (DIE / 2) * k * 1.1 + m.up * 0.42);
                d3.quaternion.copy(faceUp(Math.max(1, m.lives)));
                if (m.turn) {
                    d3.quaternion.slerp(Q.copy(faceUp(Math.max(1, m.lives - 1))), m.turn);
                    d3.position.y += Math.sin(m.turn * Math.PI) * 1.1;
                }
            }
        }
    };
}
