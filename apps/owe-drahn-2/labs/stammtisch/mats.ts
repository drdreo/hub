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
import { BEATS } from "../../src/moments/beats.ts";
import { buzz } from "../../src/moments/call.ts";
import { calm, mix } from "../../src/places/kit.ts";
import type { Act, Ctx, View } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import { lookColour } from "../drumherum/faces.tsx";
import { STRIKES, strike } from "../../src/stage/audio.ts";
import { seatSize } from "../../src/places/ring.ts";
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
    /** How high it is in the air, 0..1. */ lift: number;
    /** 0 = at its owner's, 1 = in the middle of the table, where nobody can miss it. */ show: number;
    /** 0..1: another player's die only comes to the table while it is turned. */ out: number;
    /** Jumping on the seat: height and speed. */ hop: number;
    v: number;
}
/** What other acts may ask of the mats. In `shared.mats`, treat as optional. */
export interface MatsHandle {
    /** The middle of somebody's picture. */ at(id: string): Vector3 | null;
    /** Somebody knocked at this seat. */ hop(id: string, power?: number): void;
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
    AXIS = new Vector3();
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

/** A box with the printed side drawn last, so a mat takes two draw calls and not six. With thirty people that counts. */
function cardboard() {
    const g = new BoxGeometry(W, W, 0.09),
        i = [...g.getIndex()!.array],
        printed = i.splice(24, 6);
    g.setIndex([...i, ...printed]);
    g.clearGroups();
    g.addGroup(0, 30, 0);
    g.addGroup(30, 6, 1);
    return g;
}

export function mats(): Act {
    const all = new Map<string, Mat>(),
        paper = new MeshStandardMaterial({ color: "#cbb893", roughness: 0.95 }),
        warm = new Color("#ffb060"),
        cube = new RoundedBoxGeometry(DIE, DIE, DIE, 3, 0.11),
        board = cardboard(),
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
    /** Counts the jumps to another state, so that a die in the air does not land in the wrong round. */
    let run = 0;
    const place = (v: View, ctx: Ctx, snap: boolean) => {
        if (snap) run++;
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
                    card = new Mesh(board, [paper, front]);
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
                    turn: 0,
                    lift: 0,
                    show: 0,
                    out: 0,
                    hop: 0,
                    v: 0
                };
                all.set(p.id, m);
                ctx.stage.scene.add(g, die);
            }
            const dead = !p.lives;
            if (m.look !== p.look || (snap && m.dead !== dead)) dress(m, p.look, dead);
            if (snap) {
                m.fall = dead ? 1 : 0;
                m.lives = p.lives;
                m.turn = m.lift = m.show = m.out = m.hop = m.v = 0;
            }
        }
    };
    const redo = (_: unknown, ctx: Ctx) => place(ctx.view(), ctx, false);
    const hop = (m: Mat, power: number) => {
        if (!calm && !m.dead) m.v = Math.max(m.v, power);
    };
    const handle: MatsHandle = {
        at: id => {
            const m = all.get(id);
            return m ? m.card.getWorldPosition(new Vector3()) : null;
        },
        hop: (id, power = 4.6) => {
            const m = all.get(id);
            if (m) hop(m, power);
        }
    };
    return {
        name: "mats",
        init: ctx => void (ctx.shared["mats"] = handle),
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
                const mine = e.id === ctx.me(),
                    { clock } = ctx,
                    pan = ctx.seat(e.id).pos.x / 6;
                // Up for everybody to see, over by one face, and down with the whole hand. The game is called after this.
                const my = run;
                strike(STRIKES.rattle, 0.3, pan);
                m.out = 1;
                if (calm) {
                    // No tricks in the air: it lies there, and then it shows one less.
                    m.show = 1;
                    await clock.wait(BEATS.slam);
                } else {
                    await clock.tween(260, k => my === run && (m.lift = m.show = k), ease.out);
                    await clock.tween(230, k => my === run && (m.turn = k), ease.inOut);
                    if (my !== run) return;
                    m.lives = e.lives;
                    m.turn = 0;
                    await clock.wait(BEATS.slam - 260 - 230 - 90);
                    await clock.tween(90, k => my === run && (m.lift = 1 - k), ease.in);
                }
                if (my !== run) return;
                m.lives = e.lives;
                strike(STRIKES.slam, 1, pan * 0.5);
                // The table jumps, and everything that stands around it.
                for (const o of all.values()) hop(o, o === m ? 3.4 : 1.9);
                if (!calm) buzz(mine ? 70 : 30);
                // It lies there until everybody has read it, then its owner takes it back.
                void clock.wait(520).then(async () => {
                    await clock.tween(calm ? 1 : 280, k => {
                        if (my !== run) return;
                        m.show = 1 - k;
                        m.lift = Math.sin(k * Math.PI) * 0.4;
                    });
                    if (my === run) m.show = m.lift = m.out = 0;
                });
            },
            async died(e, ctx) {
                const m = all.get(e.id);
                if (!m) return;
                const my = run;
                await ctx.clock.wait(300);
                // Over it goes, with one bounce.
                await ctx.clock.tween(560, k => my === run && (m.fall = k), ease.bounce);
                if (my !== run) return;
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
                m.v -= 30 * dt;
                m.hop += m.v * dt;
                if (m.hop <= 0) [m.hop, m.v] = [0, m.v < -2.4 ? -m.v * 0.34 : 0];
                m.up += ((mine || won ? 1 : 0) - m.up) * Math.min(1, dt * 7);
                m.g.scale.setScalar(size);
                m.g.position
                    .copy(s.pos)
                    .addScaledVector(s.inward, m.up * 0.35)
                    .setY(-0.8 + m.up * 0.42 + m.hop);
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
                // Only my own die lies on the table. The others bring theirs when they turn it.
                const d3 = m.die,
                    own = id === ctx.me();
                d3.visible = own ? m.lives > 0 && !m.dead : m.out > 0;
                if (!d3.visible) continue;
                const big = mix(own ? 1 : 0.75, 2.1, m.show);
                d3.scale.setScalar(big);
                if (own) d3.position.set(1.62, 0, 4.12);
                else d3.position.copy(s.pos).setY(0);
                // The cup stands in front of its owner, so the far side of the middle is free.
                d3.position.lerp(AXIS.copy(s.inward).multiplyScalar(own ? 1.5 : 0.9), m.show);
                d3.position.y = (DIE / 2) * big + m.lift * 1.7;
                d3.quaternion.copy(faceUp(Math.max(1, m.lives)));
                if (m.turn) d3.quaternion.slerp(Q.copy(faceUp(Math.max(1, m.lives - 1))), m.turn);
                // In the air it leans towards whoever watches, so they can read it.
                if (m.lift)
                    d3.quaternion.premultiply(Q.setFromAxisAngle(AXIS.set(1, 0, 0), m.lift * 0.5));
            }
        }
    };
}
