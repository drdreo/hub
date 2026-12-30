/**
 * The company: seats the figures, tells everyone where to look and when to be afraid, and turns game events
 * into reactions. A take only supplies bodies and its two big gags: burning a life and dying.
 */
import {
    CanvasTexture,
    DirectionalLight,
    HemisphereLight,
    Mesh,
    MeshBasicMaterial,
    PlaneGeometry,
    SRGBColorSpace,
    Vector3,
    type Object3D
} from "three";
import { LOOKS } from "../../src/acts/base/index.ts";
import { bustChance, type GameEvent } from "../../src/game/engine.ts";
import type { Act, Ctx, View } from "../../src/stage/act.ts";
import { Actor, clamp, MOODS, smooth, type Mood } from "./actor.ts";
import { coarse, dice } from "./kit.ts";

export interface Body {
    mesh: Object3D;
    pose(a: Actor, now: number): void;
    lives(n: number): void;
}
export interface Member<B extends Body> {
    a: Actor;
    b: B;
    sign: Mesh<PlaneGeometry, MeshBasicMaterial>;
    draw(turn: boolean): void;
    /** where it should stand; it slides there */ x: number;
    y: number;
    z: number;
    ry: number;
    size: number;
    glance: number;
    glanceAt: Vector3 | null;
    head: Vector3;
    waited: number;
}
export interface Take<B extends Body> {
    name: string;
    make(look: number): B;
    headY: number;
    maxTurn?: number;
    chin?: number;
    /** how much a narrow screen pushes the sides in */ squeeze?: number;
    /** how far in front of the figure its name hangs */ signOut?: number;
    radius: number;
    size: number;
    /** my own figure: how far out and how low */ mine?: {
        r: number;
        y: number;
        /** and how high once it is dead */ deadY?: number;
        signX: number;
        signY: number;
    };
    font: string;
    weight: number;
    sign: { board: string; edge: string; ink: string; dim: string; pip: string };
    /** Hands to hide behind? Then hiding starts at 13. */
    dead(m: Member<B>, on: boolean): void;
    owed(c: Cast<B>, m: Member<B>, lives: number, from: number): Promise<void>;
    died(c: Cast<B>, m: Member<B>, lost: number, total: number): Promise<void>;
    init?(c: Cast<B>): void;
    update?(c: Cast<B>, dt: number, now: number): void;
}

const v0 = new Vector3();

export class Cast<B extends Body> {
    readonly all = new Map<string, Member<B>>();
    ctx!: Ctx;
    private flying = false;
    /** Somebody or something has everyone's attention. */
    private spot: Vector3 | null = null;
    private aspect = 0;
    private rnd = dice(77);
    private turnSince = 0;
    private lineupOn = false;
    private readonly calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    constructor(readonly take: Take<B>) {}

    // ------------------------------------------------------------ public

    /** Any act, emote or button may call this. `about` is a player id or a point; default: whatever they look at. */
    react = (id: string, mood: Mood, about?: string | Vector3 | null, delay = 0) => {
        const m = this.all.get(id);
        if (!m || !(mood in MOODS)) return false;
        const at = typeof about === "string" ? (this.all.get(about)?.head ?? null) : (about ?? null);
        m.a.feel(mood, at, this.ctx.clock.t, delay);
        return true;
    };
    /** Every head turns to this point until cleared. */
    lookAt = (p: Vector3 | null) => void (this.spot = p);
    /** A jolt of the camera, unless the player asked for less motion. */
    shake(amount: number) {
        if (!this.calm) this.ctx.rig.shake(amount);
    }
    others(id: string) {
        return [...this.all.values()].filter(m => m.a.id !== id);
    }

    // ------------------------------------------------------------ act

    act(): Act {
        const on = this.events();
        return {
            name: `figuren-${this.take.name}`,
            init: async ctx => {
                this.ctx = ctx;
                coarse.k = ctx.stage.quality === "low" ? 1.4 : 1;
                ctx.shared.react = this.react;
                ctx.shared.cast = this;
                const s = ctx.stage.scene,
                    key = new DirectionalLight("#ffe2b8", 1.0),
                    rim = new DirectionalLight("#ffb46a", 1.9),
                    side = new DirectionalLight("#bfe0d2", 0.7);
                key.position.set(-3, 5, 11);
                rim.position.set(3, 7, -10);
                side.position.set(-11, 4, -1);
                s.add(key, rim, side, new HemisphereLight("#fff1dc", "#5a3a26", 0.5));
                this.take.init?.(this);
                ctx.stage.el.addEventListener("pointerdown", e => this.tap(e));
                addEventListener("keydown", this.key);
                const css = document.querySelector<HTMLLinkElement>("link[href*=googleapis]");
                await Promise.race([
                    (async () => {
                        if (css && !css.sheet) await new Promise(r => (css.onload = css.onerror = r));
                        await document.fonts.load(`${this.take.weight} 40px ${this.take.font}`);
                    })().catch(() => {}),
                    new Promise(r => setTimeout(r, 2500))
                ]);
            },
            sync: v => {
                this.flying = false;
                this.spot = null;
                this.layout(v, true);
                for (const p of v.players) {
                    const m = this.all.get(p.id)!;
                    this.setLives(m, p.lives);
                    this.setDead(m, p.lives <= 0);
                    m.a.group.position.y = m.y;
                    m.a.calm();
                }
                this.redraw();
                this.update(0, this.ctx.clock.t);
                for (const m of this.all.values()) m.a.snap();
            },
            on,
            signal: (from, kind, data) => {
                if (kind === "mood" && data && typeof data === "object") {
                    const d = data as { mood?: Mood; at?: string };
                    if (d.mood) this.react(from, d.mood, d.at);
                } else if (kind === "mood") this.react(from, String(data) as Mood);
                else if (kind === "poke") this.react(String(data), "poked", from);
            },
            update: (dt, t) => this.update(dt, t),
            dispose: () => {
                removeEventListener("keydown", this.key);
                for (const m of this.all.values()) this.remove(m);
            }
        };
    }
    setLives(m: Member<B>, n: number) {
        m.a.lives = n;
        m.b.lives(n);
    }
    setDead(m: Member<B>, on: boolean) {
        m.a.dead = on;
        m.y = this.level(m);
        this.take.dead(m, on);
    }
    redraw() {
        const v = this.ctx.view();
        for (const m of this.all.values()) m.draw(v.turn === m.a.id);
    }
    private remove(m: Member<B>) {
        m.a.group.removeFromParent();
        m.sign.removeFromParent();
        m.sign.material.map?.dispose();
        m.sign.material.dispose();
        this.all.delete(m.a.id);
    }

    /** Seats: round the table, squeezed on narrow screens, and turned a little to the camera as on a stage. */
    private layout(v: View, now = false) {
        const { ctx, take } = this,
            n = v.players.length;
        const asp = ctx.stage.camera.aspect,
            tall = asp < 0.8;
        this.aspect = asp;
        for (const m of [...this.all.values()])
            if (!v.players.some(p => p.id === m.a.id)) this.remove(m);
        for (const p of v.players) {
            let m = this.all.get(p.id);
            const fresh = !m;
            if (!m) {
                const a = new Actor(p.id, p.look, dice(p.look * 977 + 13)),
                    b = take.make(p.look);
                a.name = p.name;
                a.tremble = this.calm ? 0.25 : 1;
                a.headY = take.headY;
                a.maxTurn = take.maxTurn ?? a.maxTurn;
                a.chin = take.chin ?? a.chin;
                a.group.add(b.mesh);
                ctx.stage.scene.add(a.group);
                m = {
                    a,
                    b,
                    ...this.sign(a),
                    x: 0,
                    y: 0,
                    z: 0,
                    ry: 0,
                    size: 1,
                    glance: 0,
                    glanceAt: null,
                    head: new Vector3(),
                    waited: 0
                };
                this.all.set(p.id, m);
            }
            const s = ctx.seat(p.id),
                mine = p.id === ctx.me();
            m.a.mine = mine;
            m.size =
                take.size * (n <= 2 ? 1.22 : n <= 4 ? 1.12 : n <= 6 ? 1.02 : 0.94) * (tall ? 1.1 : 1);
            const R = (mine && take.mine ? take.mine.r : take.radius) + (m.size - 1) * 0.5;
            m.y = this.level(m);
            m.x =
                -s.inward.x *
                R *
                (tall ? (take.squeeze ?? (n <= 4 ? 0.75 : 0.8)) : n > 5 ? 1.13 : 1.04);
            m.z = -s.inward.z * R * (tall ? 1.04 : 1);
            // 0 = facing the camera, PI = turning its back.
            let face = Math.atan2(s.inward.x, s.inward.z);
            face = mine ? face - 0.8 : clamp(face, -1.62, 1.62) * 0.8;
            m.ry = face;
            if (now || fresh) this.seatDown(m);
        }
        const k = tall ? 1.12 : 1;
        const pos = tall ? new Vector3(0, 9.6 * k, 10.4 * k) : new Vector3(0, 8.7, 13.5),
            look = tall ? new Vector3(0, 0, 0.35) : new Vector3(0, 0, 0.95);
        if (this.lineupOn) return;
        if (now) {
            ctx.rig.home = { pos, look, fov: 42 };
            ctx.rig.snap(ctx.rig.home);
        } else void ctx.rig.setHome({ pos, look, fov: 42 }, 600);
    }
    private level(m: Member<B>) {
        const mine = m.a.mine ? this.take.mine : undefined;
        return mine ? (m.a.dead ? (mine.deadY ?? mine.y) : mine.y) : 0;
    }
    private seatDown(m: Member<B>) {
        m.a.group.position.set(m.x, m.y, m.z);
        m.a.group.rotation.y = m.ry;
        m.a.group.scale.setScalar(m.size);
    }

    private sign(a: Actor): Pick<Member<B>, "sign" | "draw"> {
        const W = 320,
            H = 118,
            c = Object.assign(document.createElement("canvas"), { width: W, height: H }),
            g = c.getContext("2d")!,
            s = this.take.sign;
        const map = new CanvasTexture(c);
        map.colorSpace = SRGBColorSpace;
        map.anisotropy = 4;
        const sign = new Mesh(
            new PlaneGeometry(2.3, (2.3 * H) / W),
            new MeshBasicMaterial({ map, transparent: true, depthWrite: false })
        );
        sign.renderOrder = 5;
        this.ctx.stage.scene.add(sign);
        let last = "";
        const draw = (turn: boolean) => {
            const key = `${a.name}|${a.lives}|${a.dead}|${turn}`;
            if (key === last) return;
            last = key;
            g.clearRect(0, 0, W, H);
            const col = LOOKS[a.look]!;
            // A slightly crooked little board.
            g.beginPath();
            const j = (n: number) => ((a.look * 7 + n * 5) % 5) - 2;
            g.moveTo(8, 10 + j(1));
            g.lineTo(W - 8, 8 + j(2));
            g.lineTo(W - 5 + j(3), H - 9);
            g.lineTo(6 + j(4), H - 7 + j(5));
            g.closePath();
            g.fillStyle = turn ? "#fff1cc" : s.board;
            g.strokeStyle = turn ? col : s.edge;
            g.lineWidth = turn ? 12 : 7;
            g.lineJoin = "round";
            g.fill();
            g.stroke();
            g.fillStyle = a.dead ? s.dim : turn ? "#1d120a" : s.ink;
            g.textAlign = "center";
            g.textBaseline = "middle";
            let px = 66;
            do g.font = `${this.take.weight} ${px}px ${this.take.font}`;
            while (g.measureText(a.name).width > W - 34 && (px -= 3) > 24);
            g.fillText(a.name, W / 2, a.dead ? 60 : 42);
            if (a.dead) {
                g.fillStyle = s.pip;
                g.fillRect(24, 58, W - 48, 7);
                map.needsUpdate = true;
                return;
            }
            for (let i = 0; i < 6; i++) {
                const x = W / 2 + (i - 2.5) * 39,
                    y = 88;
                g.beginPath();
                g.arc(x, y, i < a.lives ? 14 : 5, 0, 7);
                g.fillStyle = i < a.lives ? (turn ? "#1d120a" : s.pip) : s.dim;
                g.fill();
            }
            map.needsUpdate = true;
        };
        return { sign, draw };
    }

    // ------------------------------------------------------------ every frame

    private update(dt: number, now: number) {
        const { ctx, take } = this,
            v = ctx.view(),
            cam = ctx.stage.camera;
        if (Math.abs(cam.aspect - this.aspect) > 0.01 && this.all.size) this.layout(v);
        const die = ctx.shared.die?.position as Vector3 | undefined;
        const tension = v.phase === "playing" ? this.tension(v.total) : 0;
        const on = v.turn ? this.all.get(v.turn) : undefined,
            after = v.turn ? this.after(v, v.turn) : null;
        const k = 1 - Math.exp(-dt * 6),
            tall = cam.aspect < 0.8;
        const px = (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(1, ctx.stage.el.clientHeight);
        for (const m of this.all.values()) {
            const a = m.a,
                g = a.group;
            if (!this.lineupOn) {
                g.position.x += (m.x - g.position.x) * k;
                g.position.z += (m.z - g.position.z) * k;
                g.position.y += (m.y - g.position.y) * k;
                g.rotation.y += (m.ry - g.rotation.y) * k;
                g.scale.setScalar(g.scale.x + (m.size - g.scale.x) * k);
            }
            m.head.set(g.position.x, g.position.y + a.headY * m.size, g.position.z);
            // Where to look.
            a.onTurn = on === m;
            if (this.spot) a.gaze.copy(this.spot);
            else if (this.flying && die) a.gaze.copy(die);
            else if (on) {
                if (on === m) {
                    const wait = now - this.turnSince;
                    if (v.choosing) a.gaze.copy(this.candidate(m, now));
                    else if (a.mine && wait > 3.5 && wait % 7 < 2.4) a.gaze.copy(cam.position);
                    else if (wait % 5.3 > 4.3 && after) a.gaze.copy(after.head);
                    else a.gaze.set(0, 0.4, 0);
                } else {
                    this.wander(m, now, 0.3);
                    a.gaze.copy(m.glanceAt ?? on.head);
                }
            } else {
                this.wander(m, now, 1);
                a.gaze.copy(m.glanceAt ?? cam.position);
            }
            // How bad does it feel?
            const role = on === m ? 1 : after === m ? 0.85 : 0.5 + a.trait.nervous * 0.3;
            const f =
                a.dead || v.choosing || this.spot
                    ? 0
                    : clamp(tension * role * (0.75 + a.trait.nervous * 0.45));
            a.fear += (f - a.fear) * (1 - Math.exp(-dt * 5));
            const keen = a.dead
                ? tension * 0.5
                : on === m || after === m || v.choosing
                  ? 0
                  : tension * (0.35 + a.trait.mean * 0.65);
            a.keen += (keen - a.keen) * (1 - Math.exp(-dt * 4));
            const hide =
                !a.dead &&
                !v.choosing &&
                !this.spot &&
                v.total >= 13 &&
                (on === m ? this.flying : a.trait.mean < 0.6)
                    ? 1
                    : 0;
            a.hide += (hide - a.hide) * (1 - Math.exp(-dt * 9));
            a.update(dt, now);
            m.b.pose(a, now);
            // The name board hangs on the side the camera sees.
            v0.set(cam.position.x - g.position.x, 0, cam.position.z - g.position.z).normalize();
            const near = clamp((g.position.z - 1) / 4),
                d = (take.signOut ?? (tall ? 1.18 : 1.28)) * m.size;
            const s = m.sign;
            s.position.set(
                g.position.x + v0.x * d * 0.7 + (a.mine && !tall && take.mine ? take.mine.signX : 0),
                (take.signOut ? 0.38 : 0.24) +
                    near * 0.1 +
                    (a.mine && !tall ? (take.mine?.signY ?? 1.15) : 0),
                g.position.z + v0.z * d
            );
            s.quaternion.copy(cam.quaternion);
            const wpp = s.position.distanceTo(cam.position) * px;
            s.scale.setScalar(Math.max(0.82, ((tall ? 74 : 92) * wpp) / 2.3));
        }
        take.update?.(this, dt, now);
    }
    private tension(total: number) {
        return total < 10 ? total * 0.016 : [0.42, 0.52, 0.64, 0.8, 0.92, 1][Math.min(15, total) - 10]!;
    }
    private after(v: View, id: string) {
        const i = v.players.findIndex(p => p.id === id);
        for (let k = 1; k < v.players.length; k++) {
            const p = v.players[(i + k) % v.players.length]!;
            if (p.lives > 0) return this.all.get(p.id) ?? null;
        }
        return null;
    }
    private wander(m: Member<B>, now: number, much: number) {
        if (now < m.glance) return;
        const r = this.rnd();
        m.glance = now + 0.7 + this.rnd() * 2;
        if (r > much) m.glanceAt = null;
        else {
            const o = this.others(m.a.id),
                pick = o[Math.floor(this.rnd() * (o.length + 1))];
            m.glanceAt = pick ? pick.head : this.ctx.stage.camera.position;
        }
    }
    private candidate(m: Member<B>, now: number) {
        let n = 0;
        for (const o of this.all.values()) if (o !== m && !o.a.dead) n++;
        let k = Math.floor(now * 1.1) % Math.max(1, n);
        for (const o of this.all.values()) if (o !== m && !o.a.dead && k-- === 0) return o.head;
        return m.head;
    }

    // ------------------------------------------------------------ input

    /** Keys 1 to 8: my own figure acts up, and everybody at the table sees it. */
    private key = (e: KeyboardEvent) => {
        const mood = (["laugh", "taunt", "gloat", "angry", "sad", "smug", "clap", "hello"] as Mood[])[
                Number(e.key) - 1
            ],
            me = this.ctx.me();
        if (!mood || !me) return;
        this.react(me, mood, this.ctx.view().turn);
        this.ctx.send({ t: "signal", kind: "mood", data: { mood, at: this.ctx.view().turn } });
    };
    /** Tap a figure: it is a poke, or the choice of victim while I am choosing. */
    private tap(e: PointerEvent) {
        if ((e.target as HTMLElement).closest("button")) return;
        const r = this.ctx.stage.el.getBoundingClientRect(),
            cam = this.ctx.stage.camera;
        let best: Member<B> | null = null,
            near = 9e9;
        for (const m of this.all.values()) {
            v0.copy(m.head).project(cam);
            const d = Math.hypot(
                ((v0.x + 1) / 2) * r.width - (e.clientX - r.left),
                ((1 - v0.y) / 2) * r.height - (e.clientY - r.top)
            );
            if (d < near) {
                near = d;
                best = m;
            }
        }
        if (!best || near > Math.max(46, r.width * 0.06)) return;
        const v = this.ctx.view(),
            me = this.ctx.me();
        if (v.turn === me && v.choosing && !v.busy && best.a.id !== me && !best.a.dead)
            this.ctx.send({ t: "choose", target: best.a.id });
        else {
            this.react(best.a.id, "poked", cam.position);
            this.ctx.send({ t: "signal", kind: "poke", data: best.a.id });
        }
    }

    // ------------------------------------------------------------ the game

    private events(): Act["on"] {
        const now = () => this.ctx.clock.t,
            wait = (ms: number) => this.ctx.clock.wait(ms);
        const settle = () => {
            this.layout(this.ctx.view());
            this.redraw();
        };
        const revive = () => {
            for (const p of this.ctx.view().players) {
                const m = this.all.get(p.id);
                if (!m) continue;
                this.setLives(m, p.lives);
                if (m.a.dead) m.a.kick(15, -4);
                this.setDead(m, false);
            }
        };
        return {
            joined: e => {
                settle();
                const m = this.all.get(e.id);
                if (!m) return;
                m.a.kick(14, 5);
                m.a.feel("hello", this.ctx.stage.camera.position, now());
            },
            left: settle,
            readied: e => {
                if (e.ready) this.react(e.id, "smug");
            },
            reset: () => {
                settle();
                revive();
            },
            started: async () => {
                settle();
                revive();
                let i = 0;
                for (const m of this.all.values()) {
                    m.a.feel(
                        "hello",
                        m.a.mine ? this.ctx.stage.camera.position : null,
                        now(),
                        i++ * 0.07
                    );
                }
                await wait(900);
            },
            turn: e => {
                this.turnSince = now();
                this.redraw();
                const m = this.all.get(e.id);
                if (m && e.why !== "chosen") m.a.kick(14, 1.6);
            },
            rolled: e => {
                this.flying = true;
                const m = this.all.get(e.id);
                if (!m) return;
                if (bustChance(e.before) >= 0.5) {
                    m.a.feel("throw", null, now(), 0, 0.42);
                } else m.a.feel("throw", null, now());
            },
            settled: async e => {
                this.flying = false;
                const m = this.all.get(e.id);
                if (!m) return;
                const risk = bustChance(e.before);
                if (e.bust) {
                    this.spot = m.head;
                    m.a.feel("shock", this.ctx.stage.camera.position, now());
                    for (const o of this.others(e.id))
                        if (!o.a.dead) o.a.feel("shock", m.head, now(), 0.05 + this.rnd() * 0.12, 0.8);
                    await wait(420);
                } else if (risk > 0) {
                    m.a.feel(!e.counted ? "smug" : "relief", null, now());
                    for (const o of this.others(e.id))
                        if (o.a.dead || o.a.trait.mean > 0.4)
                            o.a.feel("bored", null, now(), 0.15 + this.rnd() * 0.3);
                    await wait(180 + risk * 420);
                } else if (!e.counted) m.a.feel("smug", null, now(), 0, 0.9);
            },
            died: async e => {
                const m = this.all.get(e.id);
                if (!m) return;
                this.spot = m.head;
                for (const o of this.others(e.id)) {
                    const mean = o.a.dead ? 1 : o.a.trait.mean,
                        r = this.rnd();
                    o.a.feel(
                        mean < 0.35 && r < 0.6 ? "shock" : r < mean * 0.8 ? "gloat" : "laugh",
                        m.head,
                        now(),
                        0.55 + this.rnd() * 0.55
                    );
                }
                m.a.lives = 0;
                await this.take.died(this, m, e.livesLost, e.total);
                this.spot = null;
                m.a.dead = true;
                this.redraw();
            },
            owed: async e => {
                const m = this.all.get(e.id);
                if (!m) return;
                this.spot = m.head;
                for (const o of this.others(e.id))
                    if (!o.a.dead) o.a.feel("shock", m.head, now(), 0.55 + this.rnd() * 0.2, 0.9);
                m.a.lives = e.lives;
                await this.take.owed(this, m, e.lives, e.from);
                this.redraw();
                this.spot = null;
                for (const o of this.others(e.id)) {
                    if (o.a.dead) continue;
                    // Now everybody has to look like a bad choice.
                    o.a.feel(this.rnd() < 0.5 ? "innocent" : "plead", m.head, now(), this.rnd() * 0.5);
                }
            },
            chose: async e => {
                const m = this.all.get(e.id),
                    t = this.all.get(e.target);
                if (!m || !t) return;
                this.spot = t.head;
                m.a.feel("point", t.head, now());
                t.a.feel("shock", m.head, now(), 0.22, 0.75);
                for (const o of this.others(e.id))
                    if (o !== t)
                        o.a.feel(
                            this.rnd() < 0.5 ? "gloat" : "laugh",
                            t.head,
                            now(),
                            0.4 + this.rnd() * 0.3,
                            1.5
                        );
                await wait(820);
                this.spot = null;
                // My own figure takes it up with me.
                t.a.feel("betrayed", t.a.mine ? this.ctx.stage.camera.position : m.head, now());
                m.a.feel("smug", t.head, now(), 0.15);
            },
            over: async e => {
                const m = this.all.get(e.winner);
                this.redraw();
                if (!m) return;
                this.spot = m.head;
                m.a.feel("cheer", this.ctx.stage.camera.position, now(), 0, 6);
                for (const o of this.others(e.winner))
                    o.a.feel(
                        this.rnd() < 0.7 ? "clap" : "sad",
                        m.head,
                        now(),
                        0.4 + this.rnd() * 0.9,
                        4
                    );
                await wait(700);
            }
        } satisfies { [K in GameEvent["type"] | "settled"]?: (e: any) => void | Promise<void> };
    }

    /** For looking at the cast: a row, facing us. */
    lineup(ids = [...this.all.keys()], cols = 4) {
        this.lineupOn = true;
        ids.forEach((id, i) => {
            const g = this.all.get(id)!.a.group,
                r = Math.floor(i / cols),
                n = Math.min(cols, ids.length - r * cols);
            g.position.set(((i % cols) - (n - 1) / 2) * 3.4, 0, 6 - r * 4.6);
            g.rotation.y = 0;
            g.scale.setScalar(1);
        });
        const rows = Math.ceil(ids.length / cols);
        this.ctx.rig.snap({
            pos: new Vector3(0, 5 + rows * 1.4, 13 + rows * 1.8 + (cols - 3) * 1.2),
            look: new Vector3(0, 0.9, 6 - (rows - 1) * 2.2),
            fov: 42
        });
        this.ctx.rig.home = { pos: this.ctx.rig.pos.clone(), look: this.ctx.rig.look.clone(), fov: 42 };
    }
}
export { smooth };
