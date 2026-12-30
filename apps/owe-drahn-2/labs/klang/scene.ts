/** Three small pictures that show the sound. They only read what the sound code has written down, so both stay together. */
import {
    AmbientLight,
    BoxGeometry,
    BufferAttribute,
    BufferGeometry,
    CanvasTexture,
    Color,
    CylinderGeometry,
    DirectionalLight,
    DoubleSide,
    Group,
    HemisphereLight,
    LatheGeometry,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    SRGBColorSpace,
    TorusGeometry,
    Vector2,
    Vector3,
    type Object3D
} from "three";
import { ToneMappingMode } from "postprocessing";
import { LOOKS } from "../../src/acts/base/index.ts";
import type { Act, Ctx } from "../../src/stage/act.ts";
import { TABLE } from "../../src/stage/stage.ts";
import type { Klang } from "./api.ts";
import { clamp, mix } from "./desk.ts";

export const SKIN = {
    a: { back: "#2c4238", ink: "#f6e6c6", paper: "#5a3a24", hot: "#e0532f" },
    b: { back: "#e4d3b0", ink: "#231d1a", paper: "#fff6e0", hot: "#d3361d" },
    c: { back: "#d9a62e", ink: "#2a1a14", paper: "#fff3d6", hot: "#c22f22" }
} as Record<string, { back: string; ink: string; paper: string; hot: string }>;

const canvas = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
    draw(c.getContext("2d")!);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
};
const solid = (color: string, roughness = 0.8, metalness = 0) =>
    new MeshStandardMaterial({ color, roughness, metalness });
const put = <T extends Object3D>(o: T, x: number, y: number, z: number, shadow = true) => {
    o.position.set(x, y, z);
    o.castShadow = shadow;
    o.receiveShadow = true;
    return o;
};
function light(ctx: Ctx, back: string, sun: number, fill: number, warm: string) {
    const s = ctx.stage.scene;
    s.background = new Color(back);
    const l = new DirectionalLight(warm, sun);
    l.position.set(-5, 11, 4);
    l.castShadow = true;
    l.shadow.mapSize.setScalar(ctx.stage.quality === "low" ? 512 : 1024);
    l.shadow.radius = 5;
    Object.assign(l.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 });
    s.add(l, new AmbientLight("#fff", fill), new HemisphereLight("#fff", back, fill * 0.6));
    ctx.stage.bloom.intensity = 0;
    // Paper and wood want their own colours, not a film look.
    ctx.stage.tone.mode = ToneMappingMode.NEUTRAL;
    ctx.stage.vignette.darkness = 0.32;
    // In landscape the buttons sit low, so the table moves up.
    if (ctx.stage.camera.aspect > 1)
        ctx.rig.home = { pos: new Vector3(0, 9.6, 12.4), look: new Vector3(0, 0, 1.5), fov: 42 };
    ctx.rig.snap(ctx.rig.home);
}
/** On a phone the side seats would be off the screen, so everyone squeezes in. */
const squeeze = (ctx: Ctx) => (ctx.stage.camera.aspect < 0.8 ? 0.7 : 1);
/** In landscape my own place would hide behind the buttons. */
const nearer = (ctx: Ctx, z: number) => (ctx.stage.camera.aspect > 1 && z > 6 ? 0.68 : 1);
let seed = 9;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** a: a table, a string across it, and a rider that shortens it by one notch per point. */
export function stringWorld(k: Klang): Act {
    const N = 72,
        R = 6,
        X0 = -3.3,
        X1 = 3.3,
        Z = -1.6,
        Y = 0.86,
        xs = (n: number) => mix(X0 + 0.12, X1 - 0.75, Math.min(16, n) / 15.4);
    let geo: BufferGeometry,
        rider: Group,
        peg: Group,
        shown = 0,
        wobble = 0;
    return {
        name: "string-world",
        init(ctx) {
            const s = ctx.stage.scene;
            light(ctx, SKIN.a!.back, 3.2, 0.7, "#ffe2b4");
            const wood = canvas(1024, 1024, g => {
                for (let p = 0; p < 6; p++) {
                    const y = p * 171;
                    g.fillStyle = `hsl(${24 + rnd() * 5} ${38 + rnd() * 8}% ${30 + rnd() * 7}%)`;
                    g.fillRect(0, y, 1024, 171);
                    for (let i = 0; i < 60; i++) {
                        g.strokeStyle = `rgba(${rnd() < 0.7 ? "35,16,6" : "214,150,92"},${
                            0.05 + rnd() * 0.13
                        })`;
                        g.lineWidth = 0.6 + rnd() * 2.2;
                        const yy = y + rnd() * 171,
                            b = (rnd() - 0.5) * 34;
                        g.beginPath();
                        g.moveTo(0, yy);
                        g.bezierCurveTo(300, yy + b, 700, yy - b, 1024, yy + b * 0.4);
                        g.stroke();
                    }
                    g.fillStyle = "rgba(15,6,2,.75)";
                    g.fillRect(0, y - 2, 1024, 4);
                }
                // Somebody's glass stood here for years.
                g.strokeStyle = "rgba(25,10,3,.28)";
                g.lineWidth = 7;
                for (const [x, y] of [
                    [300, 700],
                    [742, 640],
                    [660, 830]
                ] as const) {
                    g.beginPath();
                    g.arc(x, y, 58, rnd() * 3, rnd() * 3 + 4.6);
                    g.stroke();
                }
            });
            const top = new MeshStandardMaterial({ map: wood, roughness: 0.62 });
            s.add(
                put(
                    new Mesh(new CylinderGeometry(TABLE.radius, TABLE.radius * 0.97, 0.5, 72), [
                        solid("#4a2d1a"),
                        top,
                        top
                    ]),
                    0,
                    -0.25,
                    0
                )
            );
            // The board with its sixteen notches. The last one is where nobody wants to be.
            const scale = canvas(1024, 220, g => {
                g.fillStyle = "#c79a5b";
                g.fillRect(0, 0, 1024, 220);
                for (let i = 0; i < 40; i++) {
                    g.fillStyle = `rgba(90,50,20,${rnd() * 0.12})`;
                    g.fillRect(0, rnd() * 220, 1024, 1 + rnd() * 3);
                }
                g.font = "800 74px 'Bricolage Grotesque', sans-serif";
                g.textAlign = "center";
                for (let n = 0; n <= 16; n++) {
                    const x = ((xs(n) - X0 + 0.3) / (X1 - X0 + 0.6)) * 1024;
                    g.fillStyle = n >= 16 ? "#a3200f" : n >= 10 ? "#8a2f14" : "#3b210f";
                    g.fillRect(x - 3, 140, n % 5 ? 5 : 8, n % 5 ? 44 : 72);
                    if (n && n % 5 === 0) g.fillText(String(n), x, 122);
                }
            });
            const board = new Mesh(new BoxGeometry(X1 - X0 + 0.6, 0.42, 1.5), [
                ...[0, 1].map(() => solid("#7b532c")),
                new MeshStandardMaterial({ map: scale, roughness: 0.55 }),
                ...[0, 1, 2].map(() => solid("#8a5e33"))
            ]);
            s.add(put(board, 0, 0.21, Z));
            for (const x of [X0, X1])
                s.add(
                    put(new Mesh(new BoxGeometry(0.13, 0.46, 0.7), solid("#efe2c2", 0.4)), x, 0.62, Z)
                );
            peg = new Group();
            peg.add(
                put(
                    new Mesh(new CylinderGeometry(0.13, 0.17, 0.9, 20), solid("#2c1a10", 0.35)),
                    0,
                    0,
                    0
                )
            );
            peg.add(
                put(new Mesh(new BoxGeometry(0.86, 0.4, 0.17), solid("#2c1a10", 0.35)), 0, 0.55, 0)
            );
            peg.add(
                put(
                    new Mesh(new CylinderGeometry(0.07, 0.07, 0.2, 12), solid("#efe2c2", 0.4)),
                    0.3,
                    0.55,
                    0
                )
            );
            put(peg, X1 + 0.62, 0.62, Z);
            s.add(peg);
            rider = new Group();
            rider.add(
                put(new Mesh(new BoxGeometry(0.16, 0.5, 0.92), solid(SKIN.a!.hot, 0.5)), 0, 0, 0)
            );
            put(rider, X0, 0.63, Z);
            s.add(rider);
            geo = new BufferGeometry();
            geo.setAttribute("position", new BufferAttribute(new Float32Array((N + 1) * R * 3), 3));
            const idx: number[] = [];
            // The middle segment comes last, so a snapped string can leave it out.
            for (const i of [...Array(N).keys()].sort(
                (a, b) => Number(a === N / 2 - 1) - Number(b === N / 2 - 1)
            ))
                for (let j = 0; j < R; j++) {
                    const a = i * R + j,
                        b = i * R + ((j + 1) % R);
                    idx.push(a, a + R, b, b, a + R, b + R);
                }
            geo.setIndex(idx);
            const wire = new Mesh(
                geo,
                new MeshStandardMaterial({
                    color: "#fff1cf",
                    roughness: 0.25,
                    metalness: 0.35,
                    emissive: "#8a6a3a",
                    emissiveIntensity: 0.5,
                    side: DoubleSide
                })
            );
            wire.castShadow = true;
            wire.frustumCulled = false;
            s.add(wire);
        },
        update(dt, _t, ctx) {
            const d = k.desk,
                t = d.heard();
            // While cranking or slipping, the rider sits where the last click left it.
            let goal = k.take.n,
                snap = -1e9,
                pluck = -1e9;
            for (const m of d.marks) {
                if (m.at > t) {
                    if (m.kind === "crank") goal = Math.min(goal, m.round! - 1);
                    continue;
                }
                if (
                    (m.kind === "crank" || m.kind === "slip") &&
                    t - m.at < 0.4 &&
                    m.round !== undefined
                )
                    goal = m.round;
                if (m.kind === "snap") snap = m.at;
                if (m.kind === "pluck") pluck = m.at;
            }
            shown += (goal - shown) * Math.min(1, dt * 30);
            rider.position.x = xs(shown);
            peg.rotation.y = -shown * 0.42;
            const broken = snap > pluck - 0.3 && t - snap < 6,
                n = shown,
                amp = d.pulse("pluck", 3.2) * 0.17 + (n >= 10 ? (n - 9) * 0.004 : 0),
                x0 = xs(n);
            wobble += dt * (62 + n * 2);
            const p = geo.attributes.position as BufferAttribute,
                ring = (i: number, x: number, y: number, a: number) => {
                    for (let j = 0; j < R; j++) {
                        const q = (j / R) * Math.PI * 2,
                            r = 0.05;
                        p.setXYZ(
                            i * R + j,
                            x - Math.sin(a) * Math.cos(q) * r,
                            y + Math.cos(a) * Math.cos(q) * r,
                            Z + Math.sin(q) * r
                        );
                    }
                };
            if (broken) {
                const c = 1 - Math.exp(-(t - snap) * 9),
                    tw = Math.exp(-(t - snap) * 2.2) * Math.sin(t * 34) * 0.5,
                    half = (N + 1) / 2,
                    L = (X1 - X0) / N;
                for (const side of [-1, 1]) {
                    let x = side < 0 ? X0 : X1,
                        y = Y,
                        a = 0;
                    for (let i = 0; i < half; i++) {
                        const v = side < 0 ? i : N - i,
                            u = i / half;
                        a = c * (u ** 1.6 * 9 + 0.5 * Math.sin(u * 3)) + tw * u;
                        if (i) {
                            x -= side * Math.cos(a) * L;
                            y += Math.sin(a) * L;
                        }
                        ring(v, x, Math.max(0.48, y), -side * a);
                    }
                }
            } else
                for (let i = 0; i <= N; i++) {
                    const x = mix(X0, X1, i / N),
                        u = clamp((x - x0) / (X1 - x0)),
                        y =
                            Y +
                            (x > x0
                                ? amp *
                                  (Math.sin(Math.PI * u) * Math.sin(wobble) +
                                      0.35 * Math.sin(2 * Math.PI * u) * Math.sin(wobble * 1.93))
                                : 0);
                    ring(i, x, y, 0);
                }
            geo.setDrawRange(0, (N - (broken ? 1 : 0)) * R * 6);
            p.needsUpdate = true;
            geo.computeVertexNormals();
            shakeWith(k, ctx);
        }
    };
}

/** b: the table is a loudspeaker with a piston. Sixteen blocks round the rim are the bar. */
export function pumpWorld(k: Klang): Act {
    let piston: Group, cone: Mesh;
    const cells: Mesh<BoxGeometry, MeshStandardMaterial>[] = [],
        cold = new Color("#4b423a"),
        warm = new Color("#e8a22b"),
        hot = new Color(SKIN.b!.hot),
        col = new Color();
    return {
        name: "pump-world",
        init(ctx) {
            const s = ctx.stage.scene;
            light(ctx, SKIN.b!.back, 2.2, 0.75, "#fff4dd");
            s.add(
                put(
                    new Mesh(new CylinderGeometry(5.05, 5.2, 0.5, 72), solid("#17130f", 0.8)),
                    0,
                    -1.25,
                    0
                )
            );
            const rim = new LatheGeometry(
                [
                    new Vector2(3.6, -0.95),
                    new Vector2(3.6, -0.24),
                    new Vector2(5.05, -0.24),
                    new Vector2(5.15, -1.2)
                ],
                72
            );
            s.add(
                put(
                    new Mesh(
                        rim,
                        new MeshStandardMaterial({ color: "#38302a", roughness: 0.6, side: DoubleSide })
                    ),
                    0,
                    0,
                    0
                )
            );
            const rub = put(
                new Mesh(new TorusGeometry(3.62, 0.3, 14, 80), solid("#17130f", 0.45)),
                0,
                -0.2,
                0
            );
            rub.rotation.x = Math.PI / 2;
            s.add(rub);
            cone = put(
                new Mesh(
                    new LatheGeometry(
                        [
                            new Vector2(1.45, -0.42),
                            new Vector2(2.1, -0.34),
                            new Vector2(2.9, -0.22),
                            new Vector2(3.55, -0.02)
                        ],
                        72
                    ),
                    new MeshStandardMaterial({ color: "#8c6b4f", roughness: 0.95, side: DoubleSide })
                ),
                0,
                0,
                0
            );
            piston = new Group();
            const face = canvas(512, 512, g => {
                g.fillStyle = SKIN.b!.hot;
                g.fillRect(0, 0, 512, 512);
                g.strokeStyle = "#fff6e0";
                g.lineWidth = 16;
                g.beginPath();
                g.arc(256, 256, 214, 0, 7);
                g.stroke();
                g.fillStyle = "#fff6e0";
                for (let i = 0; i < 8; i++) {
                    g.beginPath();
                    g.arc(
                        256 + Math.cos((i * Math.PI) / 4) * 214,
                        256 + Math.sin((i * Math.PI) / 4) * 214,
                        21,
                        0,
                        7
                    );
                    g.fill();
                }
            });
            const top = new MeshStandardMaterial({ map: face, roughness: 0.6 });
            piston.add(
                put(
                    new Mesh(new CylinderGeometry(1.62, 1.5, 0.6, 56), [
                        solid("#8f2413", 0.5),
                        top,
                        top
                    ]),
                    0,
                    -0.3,
                    0
                )
            );
            s.add(cone, piston);
            for (let i = 0; i < 16; i++) {
                // The bar starts in front of me and runs clockwise.
                const a = Math.PI / 2 + ((i + 0.5) / 16) * Math.PI * 2,
                    m = new Mesh(new BoxGeometry(1.28, 1, 0.62), solid("#4b423a", 0.5));
                put(m, Math.cos(a) * 4.42, -0.2, Math.sin(a) * 4.42);
                m.rotation.y = -a + Math.PI / 2;
                s.add(m);
                cells.push(m);
            }
        },
        update(dt, _t, ctx) {
            const d = k.desk,
                t = d.heard(),
                n = k.take.n,
                kick = d.pulse("kick", 11),
                boom = d.pulse("snap", 3),
                y = -0.02 + kick * 0.34 - boom * 0.3;
            let cell = -1;
            for (const m of d.marks)
                if (m.kind === "step" && m.at <= t) cell = t - m.at < 0.3 ? m.round! : -1;
            piston.position.y = y;
            cone.position.y = y * 0.75;
            const die = ctx.shared.die as Mesh | undefined;
            if (die && !ctx.view().busy) die.position.y = TABLE.dieSize / 2 + y;
            const live = ctx.view().phase !== "lobby" || n > 0;
            cells.forEach((m, i) => {
                // Block i sounds on step i. Block 0 is the downbeat, block 15 the last room you have.
                const on = i >= 1 && i <= n && live,
                    now = i === cell,
                    h =
                        (on ? 0.62 : 0.2) +
                        (now ? (on ? 0.42 : 0.14) : 0) +
                        boom * 0.6 * Math.abs(Math.sin(i * 7.3 + t * 20));
                m.scale.y += (h - m.scale.y) * Math.min(1, dt * 28);
                m.position.y = -0.22 + m.scale.y / 2;
                col.copy(on ? warm : cold);
                if (on) col.lerp(hot, clamp((i - 5) / 8));
                m.material.color.lerp(col, Math.min(1, dt * 16));
                m.material.emissive.copy(m.material.color);
                m.material.emissiveIntensity = now ? 0.75 : on ? 0.16 : 0;
            });
            shakeWith(k, ctx);
        }
    };
}

/** Stacks of chips for lives, and one thing that stands in front of whoever is next. */
export function chipSeats(k: Klang): Act {
    const seats = new Map<string, Mesh[]>(),
        chip = new CylinderGeometry(0.46, 0.46, 0.17, 28);
    let token: Group,
        to = new Vector3(0, 0, 4),
        from = new Vector3(0, 0, 4),
        go = 0,
        len = 1;
    const spot = (ctx: Ctx, id: string) => {
            const s = ctx.seat(id);
            s.pos.x *= squeeze(ctx);
            s.pos.z *= nearer(ctx, s.pos.z) < 1 ? 0.92 : 1;
            return s.pos
                .clone()
                .addScaledVector(s.inward, k.id === "b" ? 0.15 : 2.05)
                .addScaledVector(new Vector3(-s.inward.z, 0, s.inward.x), k.id === "b" ? 1.25 : 0.75);
        },
        move = (p: Vector3, sec: number) => {
            from = token.position.clone();
            to = p;
            go = 0;
            len = sec;
        },
        place = (ctx: Ctx) => {
            const v = ctx.view();
            for (const [id, l] of seats)
                if (!v.players.some(p => p.id === id)) {
                    for (const m of l) m.removeFromParent();
                    seats.delete(id);
                }
            for (const p of v.players) {
                let l = seats.get(p.id);
                if (!l) {
                    const mat = solid(LOOKS[p.look]!, 0.55);
                    l = Array.from({ length: 6 }, () => put(new Mesh(chip, mat), 0, 0, 0));
                    seats.set(p.id, l);
                    ctx.stage.scene.add(...l);
                }
                const s = ctx.seat(p.id).pos,
                    side = squeeze(ctx),
                    mine = nearer(ctx, s.z),
                    up = (side < 1 && Math.abs(s.x) > 1) || mine < 1 ? 0.2 : 0;
                s.x = s.x * side - (mine < 1 ? 1.1 : 0);
                s.z *= mine;
                l.forEach((m, i) => {
                    m.position.set(
                        s.x + Math.sin(i * 5.1 + p.look) * 0.05,
                        (k.id === "b" ? -0.5 : -0.2) + up * (k.id === "b" ? 3 : 1) + 0.09 + i * 0.185,
                        s.z + Math.cos(i * 3.7) * 0.05
                    );
                    m.visible = i < p.lives;
                });
            }
            token.visible = !!v.turn;
        };
    const redo = (_: unknown, ctx: Ctx) => place(ctx);
    return {
        name: "chip-seats",
        init(ctx) {
            token = new Group();
            if (k.id === "b") {
                token.add(
                    put(
                        new Mesh(new CylinderGeometry(0.3, 0.3, 0.9, 24), solid("#c9b48a", 0.25, 0.7)),
                        0,
                        0.2,
                        0
                    ),
                    put(
                        new Mesh(new CylinderGeometry(0.34, 0.34, 0.16, 24), solid(SKIN.b!.hot, 0.4)),
                        0,
                        0.66,
                        0
                    ),
                    put(
                        new Mesh(new CylinderGeometry(0.34, 0.34, 0.16, 24), solid(SKIN.b!.hot, 0.4)),
                        0,
                        -0.26,
                        0
                    )
                );
            } else {
                const glass = new Mesh(
                    new CylinderGeometry(0.4, 0.31, 0.86, 28, 1, true),
                    new MeshStandardMaterial({
                        color: "#eef5e6",
                        transparent: true,
                        opacity: 0.36,
                        roughness: 0.08,
                        side: DoubleSide
                    })
                );
                token.add(
                    put(glass, 0, 0.43, 0),
                    put(
                        new Mesh(new CylinderGeometry(0.36, 0.3, 0.56, 28), solid("#e4b23c", 0.25)),
                        0,
                        0.3,
                        0
                    )
                );
            }
            ctx.stage.scene.add(token);
        },
        sync(v, ctx) {
            place(ctx);
            if (v.turn) {
                to = spot(ctx, v.turn);
                token.position.copy(to);
                go = 1;
            }
        },
        on: {
            joined: redo,
            left: redo,
            started: redo,
            died: redo,
            reset: redo,
            over: redo,
            owed: redo,
            chose: (e, ctx) => move(spot(ctx, e.target), 0.5),
            turn(e, ctx) {
                token.visible = true;
                if (e.why !== "chosen") move(spot(ctx, e.id), 0.24);
            }
        },
        update(dt, t, ctx) {
            go = Math.min(1, go + dt / len);
            const e = go * go * (3 - 2 * go);
            token.position.lerpVectors(from, to, e);
            token.position.y =
                (k.id === "b" ? 0.1 : 0) + Math.sin(go * Math.PI) * (k.id === "b" ? 0.9 : 0);
            const v = ctx.view(),
                cur = v.turn && seats.get(v.turn);
            if (cur) cur.forEach((m, i) => (m.rotation.y = Math.sin(t * 5 + i) * 0.2));
        }
    };
}

function shakeWith(k: Klang, ctx: Ctx) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const m = k.desk.marks.findLast(x => x.kind === "snap" && x.at <= k.desk.heard());
    if (m && !(m as any).felt) {
        (m as any).felt = true;
        ctx.rig.shake(0.35 + m.v * 0.35);
    }
}

/** c: cardboard regulars. Their mouths move with the formants, and they have one tooth per life. */
export function mouthWorld(k: Klang): Act {
    interface Head {
        m: Mesh<PlaneGeometry, MeshBasicMaterial>;
        g: CanvasRenderingContext2D;
        t: CanvasTexture;
        key: string;
        nod: number;
    }
    const heads = new Map<string, Head>();
    return {
        name: "mouth-world",
        init(ctx) {
            const s = ctx.stage.scene;
            light(ctx, SKIN.c!.back, 1.9, 0.75, "#fff1d8");
            const cloth = canvas(1024, 1024, g => {
                g.fillStyle = "#f6ead2";
                g.fillRect(0, 0, 1024, 1024);
                g.fillStyle = "rgba(190,38,28,.5)";
                for (let i = 0; i < 16; i += 2) {
                    g.fillRect(i * 64, 0, 64, 1024);
                    g.fillRect(0, i * 64, 1024, 64);
                }
                g.fillStyle = "rgba(120,20,10,.05)";
                for (let i = 0; i < 1024; i += 4) {
                    g.fillRect(i, 0, 1, 1024);
                    g.fillRect(0, i, 1024, 1);
                }
            });
            const top = new MeshStandardMaterial({ map: cloth, roughness: 0.95 });
            s.add(
                put(
                    new Mesh(new CylinderGeometry(TABLE.radius, TABLE.radius * 1.02, 0.9, 72), [
                        solid("#cf6a55", 0.95),
                        top,
                        top
                    ]),
                    0,
                    -0.45,
                    0
                )
            );
        },
        update(dt, t, ctx) {
            const v = ctx.view(),
                d = k.desk,
                now = d.heard();
            for (const [id, h] of heads)
                if (!v.players.some(p => p.id === id)) {
                    h.m.removeFromParent();
                    h.t.dispose();
                    heads.delete(id);
                }
            const crowd = d.marks.findLast(m => m.kind === "crowd" && m.at <= now),
                hum = v.phase === "playing" ? k.take.n / 15 : 0,
                ooh = crowd
                    ? clamp(1 - (now - crowd.end) * 4) * (0.25 + ((crowd.round ?? 0) / 15) * 0.75)
                    : 0;
            for (const p of v.players) {
                let h = heads.get(p.id);
                if (!h) {
                    const c = Object.assign(document.createElement("canvas"), {
                            width: 256,
                            height: 320
                        }),
                        tex = new CanvasTexture(c);
                    tex.colorSpace = SRGBColorSpace;
                    h = {
                        m: new Mesh(
                            new PlaneGeometry(2.3, 2.875),
                            new MeshBasicMaterial({
                                map: tex,
                                transparent: true,
                                alphaTest: 0.4,
                                toneMapped: false
                            })
                        ),
                        g: c.getContext("2d")!,
                        t: tex,
                        key: "",
                        nod: 0
                    };
                    h.m.castShadow = true;
                    heads.set(p.id, h);
                    ctx.stage.scene.add(h.m);
                }
                const s = ctx.seat(p.id).pos.multiply(new Vector3(squeeze(ctx) * 0.98, 1, 1)),
                    mine = nearer(ctx, s.z),
                    me = p.id === ctx.me(),
                    dead = p.lives <= 0;
                let open = 0,
                    round = 0;
                for (const m of d.marks)
                    if (m.kind === "mouth" && m.who === p.id && m.at <= now && m.end + 0.05 > now) {
                        open = m.v;
                        round = m.round ?? 0;
                    }
                const talking = open > 0;
                if (!talking && !dead) {
                    open = Math.max(ooh, hum > 0.3 ? hum * 0.3 : 0);
                    round = 0.8;
                }
                h.nod +=
                    ((talking ? 0.12 : 0) +
                        (v.turn === p.id ? Math.abs(Math.sin(t * 4)) * 0.1 : 0) -
                        h.nod) *
                    Math.min(1, dt * 14);
                h.m.position.set(
                    s.x * (me ? 1 : 0.97) - (mine < 1 ? 2.2 : 0),
                    (me ? 0.35 : 0.95) + h.nod - (dead ? 0.7 : 0),
                    s.z * (me ? 1.03 : 0.95) * mine
                );
                h.m.quaternion.copy(ctx.stage.camera.quaternion);
                h.m.rotateZ(
                    dead
                        ? 0.5
                        : Math.sin(t * 1.3 + p.look * 2) * 0.03 +
                              (talking ? Math.sin(now * 23) * 0.025 : 0)
                );
                h.m.scale.setScalar((me ? 0.82 : 1) * (v.turn === p.id ? 1.08 : 1));
                // Everybody watches whoever is on.
                const look = v.turn && v.turn !== p.id ? ctx.seat(v.turn).pos : new Vector3(0, 0, 0),
                    ex = clamp((look.x - s.x) / 6, -1, 1),
                    ey = clamp((look.z - s.z) / 8, -1, 1),
                    key = [
                        Math.round(open * 12),
                        Math.round(round * 3),
                        p.lives,
                        Math.round(ex * 4),
                        Math.round(ey * 4),
                        v.turn === p.id,
                        Math.floor(t * 0.7 + p.look * 0.37) % 5 === 0 &&
                            (t * 0.7 + p.look * 0.37) % 1 < 0.09
                    ].join();
                if (key !== h.key) {
                    h.key = key;
                    face(
                        h.g,
                        p.look,
                        open,
                        round,
                        p.lives,
                        ex,
                        ey,
                        key.endsWith("true"),
                        v.turn === p.id
                    );
                    h.t.needsUpdate = true;
                }
            }
            shakeWith(k, ctx);
        }
    };
}
/** A face out of coloured paper. */
function face(
    g: CanvasRenderingContext2D,
    look: number,
    open: number,
    round: number,
    lives: number,
    ex: number,
    ey: number,
    blink: boolean,
    on: boolean
) {
    const ink = "#2a1a14",
        dead = lives <= 0,
        skin = dead ? "#a79f92" : LOOKS[look]!,
        wide = [92, 80, 98, 74, 84, 78, 102, 90][look]!,
        tall = [104, 108, 96, 112, 116, 98, 104, 92][look]!,
        cx = 128,
        cy = 176,
        blob = (x: number, y: number, w: number, h: number, c: string) => {
            g.fillStyle = c;
            g.beginPath();
            g.ellipse(x, y, w, h, 0, 0, 7);
            g.fill();
        };
    g.clearRect(0, 0, 256, 320);
    // Paper edge, so the figure lifts off any background.
    blob(cx, cy, wide + 9, tall + 9, on ? "#fff8e6" : "#efe0bd");
    blob(cx - wide, cy + 4, 19, 26, "#efe0bd");
    blob(cx + wide, cy + 4, 19, 26, "#efe0bd");
    blob(cx - wide + 2, cy + 4, 13, 19, skin);
    blob(cx + wide - 2, cy + 4, 13, 19, skin);
    blob(cx, cy, wide, tall, skin);
    const hat = dead
        ? "#6f685d"
        : ["#2f5d46", "#5b2b1d", "#3d3a34", "#8c2f22", "#2d4a63", "#e9c25a", "#4a4a4a", "#7a4524"][
              look
          ]!;
    g.fillStyle = hat;
    if (look % 4 === 0) {
        // A hat with a brim and a feather that has seen better days.
        g.beginPath();
        g.moveTo(cx - 62, cy - tall + 22);
        g.quadraticCurveTo(cx - 48, cy - tall - 62, cx, cy - tall - 52);
        g.quadraticCurveTo(cx + 50, cy - tall - 62, cx + 62, cy - tall + 22);
        g.fill();
        g.beginPath();
        g.ellipse(cx, cy - tall + 24, wide + 12, 15, 0, 0, 7);
        g.fill();
        g.strokeStyle = "#f6ead2";
        g.lineWidth = 7;
        g.beginPath();
        g.moveTo(cx + 44, cy - tall + 4);
        g.quadraticCurveTo(cx + 74, cy - tall - 22, cx + 66, cy - tall - 58);
        g.stroke();
    } else if (look % 4 === 1) {
        blob(cx, cy - tall - 14, 34, 30, hat);
        g.beginPath();
        g.ellipse(cx, cy - tall + 34, wide - 6, 44, 0, Math.PI, 0);
        g.fill();
    } else if (look % 4 === 2) {
        // Bald, with what is left of it.
        blob(cx - wide + 6, cy - 34, 17, 30, hat);
        blob(cx + wide - 6, cy - 34, 17, 30, hat);
    } else {
        g.beginPath();
        g.ellipse(cx, cy - 8, wide + 5, tall + 5, 0, Math.PI * 1.06, Math.PI * 1.94);
        g.quadraticCurveTo(cx, cy - tall + 30, cx - wide + 6, cy - 40);
        g.fill();
    }
    const eye = cy - 26,
        gap = 34;
    for (const s of [-1, 1]) {
        const x = cx + s * gap;
        g.strokeStyle = ink;
        g.lineWidth = 8;
        g.lineCap = "round";
        if (dead) {
            g.beginPath();
            g.moveTo(x - 12, eye - 12);
            g.lineTo(x + 12, eye + 12);
            g.moveTo(x + 12, eye - 12);
            g.lineTo(x - 12, eye + 12);
            g.stroke();
        } else if (blink) {
            g.beginPath();
            g.moveTo(x - 15, eye);
            g.lineTo(x + 15, eye);
            g.stroke();
        } else {
            blob(x, eye, 20, 20 + open * 5, "#fffdf4");
            blob(x + ex * 10, eye + ey * 9, 9, 9, ink);
        }
        if (!dead) {
            g.beginPath();
            g.moveTo(x - 19, eye - 31 - open * 9 + s * 3);
            g.lineTo(x + 19, eye - 31 - open * 9 - s * 3);
            g.stroke();
        }
    }
    blob(cx, cy + 6, 13, 17, "rgba(42,26,20,.2)");
    // The mouth: formants open it, vowels round it, lives fill it.
    const mw = mix(46, 24, round) + open * 8,
        mh = 5 + open * 34,
        my = cy + 52;
    g.save();
    g.beginPath();
    g.ellipse(cx, my, mw + 5, mh + 5, 0, 0, 7);
    g.fillStyle = ink;
    g.fill();
    g.clip();
    blob(cx, my + mh * 0.75, mw * 0.7, mh * 0.55, "#c4483c");
    g.fillStyle = "#fffbea";
    for (let i = 0; i < lives; i++) {
        const w = 13,
            x = cx + (i - 2.5) * (w + 2.5) - w / 2;
        g.fillRect(x, my - mh - 6, w, Math.max(7, Math.min(18, mh * 0.75 + 5)));
    }
    g.restore();
    if (look % 4 === 2 || look === 4) {
        g.fillStyle = hat;
        g.beginPath();
        g.moveTo(cx, my - mh - 14);
        g.quadraticCurveTo(cx + 34, my - mh - 24, cx + 52, my - mh + 6);
        g.quadraticCurveTo(cx + 22, my - mh - 2, cx, my - mh - 4);
        g.quadraticCurveTo(cx - 22, my - mh - 2, cx - 52, my - mh + 6);
        g.quadraticCurveTo(cx - 34, my - mh - 24, cx, my - mh - 14);
        g.fill();
    }
}
