import {
    CanvasTexture,
    Color,
    CylinderGeometry,
    Group,
    LatheGeometry,
    Mesh,
    MeshStandardMaterial,
    SplineCurve,
    SRGBColorSpace,
    Vector2,
    Vector3,
    type Object3D
} from "three";
import { LOOKS } from "../../../src/acts/base/index.ts";
import type { Act, Ctx, View } from "../../../src/stage/act.ts";

export interface Chip {
    mesh: Mesh;
    home: Vector3;
    /** Still a life on the table. Turn it off before animating a chip yourself. */ resting: boolean;
}
export interface Pawn {
    id: string;
    /** Stands at the seat, facing the centre. Takes may move, turn and squash `body` freely; `sync` puts it back. */
    root: Group;
    body: Group;
    mat: MeshStandardMaterial;
    color: Color;
    chips: Chip[];
    down: boolean;
    /** The take is animating it: leave it alone. */ busy: boolean;
}
export interface Props {
    act: Act;
    pawns: Map<string, Pawn>;
    /** Idle hop of whoever is on, 0 = frozen. */ hop: number;
    /** Tremble of pawns and chips, in units. */ rattle: number;
    /** Surface height under the chips. */ lift: (r: number) => number;
    /** Takes a life chip off the table and hands it over. Look it up before the view changes the count. */
    take(id: string): Chip | undefined;
    layDown(p: Pawn): void;
    reset(): void;
}

const FLOOR = -0.75;

/** Plain board game pieces and one chip per life. Kept simple on purpose: characters are another lab. */
export function makeProps(o: { chipR?: number; keepGone?: (c: Chip, p: Pawn) => void } = {}): Props {
    const pawns = new Map<string, Pawn>();
    const profile = [
        [0, 0],
        [0.52, 0],
        [0.55, 0.08],
        [0.5, 0.2],
        [0.36, 0.42],
        [0.24, 0.8],
        [0.2, 1.05],
        [0.27, 1.12],
        [0.2, 1.18],
        [0.3, 1.3],
        [0.36, 1.48],
        [0.33, 1.66],
        [0.2, 1.8],
        [0, 1.85]
    ].map(([x, y]) => new Vector2(x, y));
    const pawnGeo = new LatheGeometry(
            new SplineCurve(profile).getPoints(64).map(p => p.setX(Math.max(0, p.x))),
            40
        ),
        chipGeo = new CylinderGeometry(0.25, 0.25, 0.1, 28);
    const face = (color: string) => {
        const c = Object.assign(document.createElement("canvas"), { width: 128, height: 128 }),
            g = c.getContext("2d")!;
        g.fillStyle = color;
        g.fillRect(0, 0, 128, 128);
        g.strokeStyle = "#fff6e2";
        g.lineWidth = 16;
        g.setLineDash([24, 26.3]);
        g.beginPath();
        g.arc(64, 64, 55, 0, 7);
        g.stroke();
        g.setLineDash([]);
        g.lineWidth = 3;
        g.beginPath();
        g.arc(64, 64, 38, 0, 7);
        g.stroke();
        const t = new CanvasTexture(c);
        t.colorSpace = SRGBColorSpace;
        t.anisotropy = 4;
        return t;
    };
    const make = (id: string, look: number, ctx: Ctx): Pawn => {
        const root = new Group(),
            body = new Group(),
            color = LOOKS[look % LOOKS.length]!;
        const mat = new MeshStandardMaterial({ color, roughness: 0.38 });
        const m = new Mesh(pawnGeo, mat);
        m.castShadow = m.receiveShadow = true;
        body.add(m);
        root.add(body);
        ctx.stage.scene.add(root);
        const top = new MeshStandardMaterial({ map: face(color), roughness: 0.55 }),
            side = new MeshStandardMaterial({ color, roughness: 0.55 });
        const chips = Array.from({ length: 6 }, () => {
            const mesh = new Mesh(chipGeo, [side, top, top]);
            mesh.castShadow = mesh.receiveShadow = true;
            ctx.stage.scene.add(mesh);
            return { mesh, home: new Vector3(), resting: true };
        });
        return { id, root, body, mat, color: new Color(color), chips, down: false, busy: false };
    };
    const place = (view: View, ctx: Ctx) => {
        for (const [id, p] of pawns)
            if (!view.players.some(x => x.id === id)) {
                p.root.removeFromParent();
                for (const c of p.chips) c.mesh.removeFromParent();
                pawns.delete(id);
            }
        for (const x of view.players) {
            let p = pawns.get(x.id);
            if (!p) pawns.set(x.id, (p = make(x.id, x.look, ctx)));
            const s = ctx.seat(x.id),
                side = new Vector3(-s.inward.z, 0, s.inward.x),
                gap = Math.min(0.56, 3.6 / view.players.length);
            p.root.position.copy(s.pos).setY(FLOOR);
            p.root.rotation.set(0, Math.atan2(s.inward.x, s.inward.z), 0);
            p.busy = false;
            p.down = x.lives <= 0;
            p.body.position.set(0, 0, 0);
            p.body.rotation.set(0, 0, 0);
            p.body.scale.setScalar(1);
            p.mat.color.copy(p.color);
            if (p.down) props.layDown(p);
            p.chips.forEach((c, i) => {
                const at = s.inward
                    .clone()
                    .multiplyScalar(-(o.chipR ?? 4.45))
                    .addScaledVector(side, (i - 2.5) * gap);
                // Follow the rim, so a full row does not hang over the edge.
                at.setLength(o.chipR ?? 4.45);
                c.home.set(at.x, 0.05, at.z);
                c.resting = i < x.lives;
                c.mesh.visible = c.resting;
                c.mesh.position.copy(c.home);
                c.mesh.rotation.set(0, i * 1.7, 0);
                c.mesh.scale.setScalar(1);
                if (!c.resting) o.keepGone?.(c, p!);
            });
        }
    };
    const redo = (_: unknown, ctx: Ctx) => place(ctx.view(), ctx);
    const props: Props = {
        pawns,
        hop: 1,
        rattle: 0,
        lift: () => 0,
        take(id) {
            const c = pawns.get(id)?.chips.findLast(c => c.resting);
            if (c) c.resting = false;
            return c;
        },
        layDown(p) {
            p.down = true;
            p.body.rotation.set(0, 0, 1.45);
            p.body.position.set(0.7, 0.42, 0);
        },
        reset() {
            props.hop = 1;
            props.rattle = 0;
        },
        act: {
            name: "drama-seats",
            sync: place,
            on: { joined: redo, left: redo, started: redo, reset: redo },
            update(dt, t, ctx) {
                const turn = ctx.view().turn,
                    n = (k: number) => Math.sin(t * 61 + k * 17) * Math.cos(t * 47 + k * 5);
                let k = 0;
                for (const [id, p] of pawns) {
                    k++;
                    if (!p.busy && !p.down) {
                        const up = id === turn ? Math.abs(Math.sin(t * 4.6)) * 0.42 * props.hop : 0;
                        p.body.position.y += (up - p.body.position.y) * Math.min(1, dt * 22);
                        p.body.position.x = n(k) * props.rattle * 0.8;
                        p.body.rotation.z = n(k + 0.5) * props.rattle * 0.9;
                    }
                    for (const [i, c] of p.chips.entries()) {
                        if (!c.resting) continue;
                        const j = k * 7 + i;
                        c.mesh.position.set(
                            c.home.x + n(j) * props.rattle * 0.35,
                            c.home.y +
                                props.lift(c.home.length()) +
                                Math.abs(n(j + 0.3)) * props.rattle * 1.1,
                            c.home.z + n(j + 0.7) * props.rattle * 0.35
                        );
                        c.mesh.rotation.x = n(j + 0.2) * props.rattle * 1.2;
                    }
                }
            }
        }
    };
    return props;
}
export const hide = (o: Object3D) => ((o.visible = false), o);
