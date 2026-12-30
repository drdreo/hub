import { Vector3 } from "three";
import { alive } from "../../src/game/engine.ts";
import type { Act, Ctx } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import type { Shot } from "../../src/stage/rig.ts";
import { aim } from "./aim.ts";
import { Pawns } from "./pawns.ts";
import { dirOf, near, Seats, TAU } from "./seats.ts";
import { nudge, sound } from "./sound.ts";
import { Turner, type TurnTo } from "./turner.ts";

export type Framing = "lobby" | "other" | "mine" | "choose" | "duel" | "over";
/** What differs between takes: a body for the turner, and how it moves. */
export interface Take {
    name: string;
    style: "turn" | "point";
    /** Fills "Roll it yourself, or ..." */ verb: string;
    init(ctx: Ctx, show: Show): void | Promise<void>;
    update(dt: number, t: number, ctx: Ctx, show: Show): void;
    /** How to travel on a plain handover. */
    pace(show: Show): TurnTo;
    /** How a bot, or anyone who didn't aim, finds a victim. */
    pick(id: string, others: string[], show: Show): Promise<void>;
    shot(f: Framing, angle: number, show: Show): Shot;
    /** It has arrived at a player. `hard` = they were picked. */
    land?(id: string, hard: boolean, show: Show): void;
    skip?(id: string, show: Show): void;
    owed?(show: Show): Promise<void>;
    nag?(show: Show): void;
    sync?(show: Show): void;
}

const smooth = (x: number, to: number, dt: number, rate: number) =>
    to + (x - to) * Math.exp(-dt * rate);

/** The handover itself: reads events, turns the turner, moves seats, eyes and camera. Takes only draw it. */
export class Show implements Act {
    name: string;
    seats!: Seats;
    turner!: Turner;
    pawns!: Pawns;
    ctx!: Ctx;
    /** Who it currently points at while choosing. */ focus: string | null = null;
    /** Number on the HUD, so it can run down. */ count: number | null = null;
    /** Set for a moment by a pick. */ picked: { by: string; id: string; known: boolean } | null = null;
    duelAt = -1;
    /** The turn is on its way, nobody may act yet. */ handing = false;
    /** The HUD hooks in here, after everything has moved. */ draw?: () => void;
    /** Smoothed 0..1 mixes for takes to blend looks with. */
    mix = { mine: 0, duel: 0, choose: 0, heat: 0, strike: 0, rolling: 0 };
    still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    /** The stage already ticks while acts still load. */ private live = false;
    private sent = 0;
    private heard = -9;
    private muse = 0;
    private since = 0;
    private busyHands = false;
    private met = new Set<string>();
    private flung: string | null = null;
    private committed = false;
    private rolling = false;
    private thrown = false;
    constructor(readonly take: Take) {
        this.name = `turns-${take.name}`;
    }
    get view() {
        return this.ctx.view();
    }
    get mine() {
        const v = this.view;
        return v.phase === "playing" && v.turn === this.ctx.me();
    }
    get duel() {
        const v = this.view;
        return v.phase === "playing" && alive(v).length === 2;
    }
    /** `view.choosing` stays true while a chooser rolls instead, this doesn't. */
    get choosing() {
        return this.view.choosing && !this.thrown;
    }
    get choosingMe() {
        return this.mine && this.choosing && !this.view.busy && !this.committed;
    }
    get narrow() {
        return this.ctx.stage.camera.aspect < 0.7;
    }
    victims() {
        return alive(this.view)
            .map(p => p.id)
            .filter(id => id !== this.view.turn);
    }
    async init(ctx: Ctx) {
        this.ctx = ctx;
        this.seats = new Seats(ctx);
        this.turner = new Turner(this.seats);
        this.pawns = new Pawns(ctx, this.seats);
        this.turner.onPass = (id, speed) => this.passed(id, speed);
        await this.take.init(ctx, this);
        aim(ctx, this.pawns, {
            style: this.take.style,
            active: () => this.choosingMe,
            targets: () => this.victims(),
            grab: () => {
                this.busyHands = true;
                this.flung = null;
            },
            move: a => (this.take.style === "turn" ? this.turner.nudge(a) : this.turner.hold(a)),
            drop: speed => this.drop(speed),
            tap: id => this.choose(id)
        });
        if (this.still) this.turner.damp = 1;
        this.live = true;
    }
    /** Let go of it: it runs out and stops at somebody. At yourself means you roll. */
    private drop(speed: number) {
        this.busyHands = false;
        const all = alive(this.view).map(p => p.id),
            rest = this.turner.angle + Math.max(-TAU * 1.5, Math.min(TAU * 1.5, speed * 0.32)),
            hit = this.seats.closest(rest, all);
        if (!hit) return;
        const far = near(this.seats.angle(hit.id), rest) - this.turner.angle,
            laps = Math.floor(Math.abs(far) / TAU);
        if (hit.id === this.view.turn) this.flung = null;
        else this.flung = hit.id;
        const go = this.turner.turnTo(hit.id, {
            ms: 260 + Math.min(1100, Math.abs(far) * 230),
            dir: far >= 0 ? 1 : -1,
            laps,
            feel: Math.abs(far) > 1.4 ? "glide" : "drive"
        });
        const mine = this.flung;
        // A short breath to grab it again before it counts.
        if (mine)
            void go
                .then(() => this.ctx.clock.wait(260))
                .then(
                    () => this.flung === mine && !this.busyHands && this.choosingMe && this.choose(mine)
                );
    }
    /** Bring it to someone if it isn't there already: the chooser rolled after all. */
    face(id: string) {
        return this.turner.facing === id && !this.turner.moving
            ? Promise.resolve()
            : this.turner.turnTo(id, { ms: 200, dir: 0 });
    }
    choose(target: string) {
        if (!this.choosingMe || !this.victims().includes(target)) return;
        this.committed = true;
        this.flung = null;
        this.heard = this.ctx.clock.t;
        if (this.turner.facing !== target) void this.turner.turnTo(target, { ms: 300, dir: 0 });
        this.ctx.send({ t: "choose", target });
        // The table said no (too late, wrong turn): hand control back.
        void this.ctx.clock.wait(1500).then(() => (this.committed = false));
    }
    private passed(id: string, speed: number) {
        const p = this.pawns.all.get(id),
            v = this.view.players.find(x => x.id === id);
        if (!p || !v || this.view.phase === "lobby") return;
        if (v.lives <= 0) p.tease(0.3);
        else if (Math.abs(speed) > 2) {
            // Phew.
            p.squash.v -= 3.2;
            p.lean.v -= 3;
        }
    }
    private frame(ms: number) {
        const v = this.view,
            f: Framing =
                v.phase === "lobby"
                    ? "lobby"
                    : v.phase === "over"
                      ? "over"
                      : this.mine && this.choosing
                        ? "choose"
                        : this.duel
                          ? "duel"
                          : this.mine
                            ? "mine"
                            : "other";
        const who = v.phase === "over" ? v.winner : v.turn;
        const s = this.take.shot(f, this.seats.has(who) ? this.seats.angle(who) : Math.PI / 2, this);
        // Upright phones: step back and look down more steeply, or the neighbours fall off the sides.
        if (this.narrow) {
            const d = s.pos.sub(s.look),
                l = d.length() * (Math.abs(d.x) > 4 ? 1.17 : f === "duel" ? 1.4 : 1.28);
            d.y *= 1.22;
            d.setLength(l).add(s.look);
        }
        void this.ctx.rig.setHome(s, this.still ? ms * 1.6 : ms);
    }
    sync() {
        const v = this.view;
        this.seats.arrange(0);
        this.pawns.snap();
        this.count = null;
        this.committed = this.busyHands = this.rolling = this.thrown = this.handing = false;
        this.picked = null;
        this.flung = null;
        this.since = 0;
        this.met.clear();
        for (const p of v.players) if (p.lives <= 0) this.met.add(p.id);
        this.turner.snap(v.turn ?? v.winner ?? this.ctx.me());
        this.duelAt = -1;
        const m = this.mix;
        m.mine = this.mine ? 1 : 0;
        m.duel = this.duel ? 1 : 0;
        m.choose = this.choosing ? 1 : 0;
        m.strike = m.rolling = 0;
        this.frame(1);
        const s = this.ctx.rig.home;
        this.ctx.rig.snap(s);
        nudge(this.mine && !v.busy);
        this.take.sync?.(this);
    }
    signal(from: string, kind: string, data: unknown) {
        const at = (data as { at?: unknown } | null)?.at,
            v = this.view;
        if (kind !== "aim" || from === this.ctx.me() || from !== v.turn || !v.choosing) return;
        if (typeof at !== "number" || !Number.isFinite(at)) return;
        this.heard = this.ctx.clock.t;
        this.turner.hold(near(this.seats.toAngle(at), this.turner.angle));
    }
    on: Act["on"] = {
        joined: async () => {
            this.pawns.sync();
            sound.tick(1);
            await this.seats.arrange(260);
        },
        left: async e => {
            this.pawns.sync();
            this.met.delete(e.id);
            await this.seats.arrange(380);
        },
        readied: e => {
            const p = this.pawns.all.get(e.id);
            if (p && e.ready) p.hop.v = 5;
        },
        started: async e => {
            this.met.clear();
            this.duelAt = -1;
            void this.seats.arrange(500);
            this.frame(900);
            sound.whoosh();
            // Who begins? It spins until it likes someone.
            await this.turner.turnTo(e.first, { ms: 1500, laps: 2, dir: 1, feel: "glide" });
            if (this.duel) this.duelAt = this.ctx.clock.t;
        },
        rolled: async e => {
            this.rolling = this.thrown = true;
            if (this.view.choosing) this.frame(420);
            this.flung = null;
            void this.face(e.id);
            this.picked = null;
            nudge(false);
        },
        settled: () => void (this.rolling = false),
        died: async e => {
            const p = this.pawns.all.get(e.id);
            if (p) {
                p.hop.v = 9;
                p.flop.v = 6;
            }
            sound.thud(0.9);
            this.ctx.rig.shake(this.still ? 0 : 0.35);
            await this.ctx.clock.wait(700);
            if (e.alive === 2) {
                this.duelAt = this.ctx.clock.t;
                sound.whoosh(0.7);
                await Promise.all([this.seats.arrange(850), this.ctx.clock.wait(950)]);
            }
        },
        owed: async e => {
            this.committed = false;
            const run = this.ctx.clock.tween(
                800,
                k => (this.count = Math.round(e.from * (1 - k))),
                ease.out
            );
            this.frame(700);
            this.muse = this.ctx.clock.t + 0.5;
            await Promise.all([run, this.take.owed?.(this)]);
            this.count = null;
        },
        chose: async e => {
            // Nobody is told before it lands.
            this.picked = { by: e.id, id: e.target, known: false };
            const aimed = this.ctx.clock.t - this.heard < 1.6;
            if (aimed) await this.turner.turnTo(e.target, { ms: 280, dir: 0 });
            else
                await this.take.pick(
                    e.target,
                    this.victims().filter(id => id !== e.target),
                    this
                );
        },
        turn: async e => {
            const v = this.view,
                hard = e.why === "chosen",
                ps = v.players,
                T = this.turner;
            this.committed = this.thrown = false;
            this.since = 0;
            if (!hard) this.picked = null;
            this.handing = true;
            this.frame(hard ? 420 : 560);
            if (e.why === "start" || hard) {
                if (T.facing !== e.id) await T.turnTo(e.id, { ms: 260, dir: 0 });
            } else {
                const i = ps.findIndex(p => p.id === e.from),
                    j = ps.findIndex(p => p.id === e.id),
                    dead: string[] = [];
                if (i >= 0)
                    for (
                        let k = (i + 1) % ps.length;
                        k !== j && dead.length < 8;
                        k = (k + 1) % ps.length
                    )
                        if (ps[k]!.lives <= 0) dead.push(ps[k]!.id);
                // The first time it comes past a corpse it politely stops and waits. After that it knows.
                const fresh = dead.find(id => !this.met.has(id)),
                    pace = this.take.pace(this);
                if (fresh && !this.duel) {
                    this.met.add(fresh);
                    this.pawns.all.get(fresh)?.tease(0.46);
                    await T.turnTo(fresh, { ...pace, ms: 170, dir: 1 });
                    this.take.skip?.(fresh, this);
                    await this.ctx.clock.wait(230);
                    await T.turnTo(e.id, { ...pace, ms: 240, dir: 1 });
                } else await T.turnTo(e.id, { ...pace, dir: 1 });
            }
            this.handing = false;
            if (this.picked) this.picked.known = true;
            const p = this.pawns.all.get(e.id);
            if (p) {
                p.hop.v = hard ? 7.5 : 4;
                p.squash.v = hard ? -7 : -2.5;
            }
            this.mix.strike = hard ? 1 : 0;
            this.take.land?.(e.id, hard, this);
            const me = e.id === this.ctx.me();
            if (hard) {
                sound.slam();
                if (!this.still) this.ctx.rig.shake(me ? 0.5 : 0.28);
            } else sound.thud(0.35);
            if (me) sound.knock();
            nudge(me, hard);
            if (hard) await this.ctx.clock.wait(260);
        },
        over: async e => {
            this.picked = null;
            nudge(false);
            this.frame(900);
            const p = this.pawns.all.get(e.winner);
            await this.turner.turnTo(e.winner, { ms: 1100, laps: 1, dir: 1, feel: "glide" });
            this.take.land?.(e.winner, true, this);
            if (p) p.hop.v = 11;
            await this.ctx.clock.wait(500);
        },
        reset: async () => {
            this.met.clear();
            this.pawns.sync();
            this.frame(700);
            await this.seats.arrange(600);
        }
    };
    /** A bot thinking about it. Real players send where they aim. */
    private ponder(t: number) {
        const v = this.view,
            who = v.players.find(p => p.id === v.turn);
        if (!this.choosing || v.busy || this.picked || !who?.bot || who.id === this.ctx.me()) return;
        if (t < this.muse || t - this.heard < 1.5) return;
        const c = this.victims().filter(id => id !== this.turner.facing);
        if (!c.length) return;
        this.muse = t + 0.5 + Math.random() * 0.4;
        void this.turner.turnTo(c[Math.floor(Math.random() * c.length)]!, { ms: 330, dir: 0 });
    }
    update(dt: number, t: number) {
        if (!this.live) return;
        const v = this.view,
            m = this.mix;
        this.ponder(t);
        this.turner.update(
            dt,
            v.players.map(p => p.id)
        );
        const calm = v.busy ? 0 : 1;
        m.mine = smooth(m.mine, this.mine && !this.rolling ? 1 : 0, dt, 9);
        m.duel = smooth(m.duel, this.duel ? 1 : 0, dt, 5);
        m.choose = smooth(m.choose, this.choosing ? 1 : 0, dt, 8);
        m.heat = smooth(m.heat, v.total / 15, dt, 6);
        // Stays up until the turn moves on, so the result gets its moment.
        m.rolling = smooth(m.rolling, this.thrown ? 1 : 0, dt, 12);
        m.strike = smooth(m.strike, 0, dt, 2.6);

        // Who is in the line of fire?
        this.focus = null;
        if (this.choosing) {
            const hit = this.seats.closest(
                this.turner.angle,
                alive(v).map(p => p.id)
            );
            if (hit && hit.id !== v.turn) this.focus = hit.id;
        } else if (this.picked) this.focus = this.picked.id;
        const live = v.phase === "playing";
        for (const p of v.players) {
            const w = this.pawns.all.get(p.id);
            if (!w) continue;
            const up = live && v.turn === p.id;
            w.lean.to = p.lives <= 0 ? 0 : this.choosing && this.focus === p.id ? -1 : up ? 0.75 : 0;
            if (
                v.phase === "over" &&
                v.winner === p.id &&
                !this.still &&
                w.hop.x < 0.02 &&
                w.hop.v <= 0.1
            )
                w.hop.v = 6;
        }
        this.pawns.update(dt, t, dirOf(this.turner.angle, 4.8), live ? v.turn : null);

        // Let the others see where I'm aiming.
        if (this.choosingMe && t - this.sent > 0.09) {
            this.sent = t;
            this.ctx.send({
                t: "signal",
                kind: "aim",
                data: { at: +this.seats.toPlace(this.turner.angle).toFixed(3) }
            });
        }
        // Asleep? It gets impatient.
        this.since += dt * calm;
        if (this.mine && !v.busy && !this.busyHands && !this.flung && this.since > 7) {
            this.since = 2.5;
            this.take.nag?.(this);
            sound.knock();
        }
        this.take.update(dt, t, this.ctx, this);
        this.draw?.();
    }
}

/** A sensible camera that leans to whoever is up. Takes tweak it. */
export function lean(f: Framing, angle: number, still: boolean): Shot {
    const d = dirOf(angle),
        k = still ? 0.3 : 1;
    if (f === "mine") return { pos: new Vector3(0, 8.3, 11.6), look: new Vector3(0, 0, 1.5), fov: 40 };
    if (f === "choose") return { pos: new Vector3(0, 11, 11), look: new Vector3(0, 0, 0.5), fov: 42 };
    if (f === "duel") {
        // Seen from the side, so there is a line between the two of them. If I'm only watching it already is one.
        const across = Math.abs(d.x) > 0.6;
        return {
            pos: new Vector3(across ? 0 : 6.6, 6.6, across ? 13 : 11.6),
            look: new Vector3(
                d.x * 0.5 * k + (across ? 0 : 0.3),
                0.1,
                (across ? 0.3 : 0.7) + d.z * 0.35 * k
            ),
            fov: 41
        };
    }
    if (f === "lobby" || f === "over")
        return { pos: new Vector3(0, 8.6, 12), look: new Vector3(0, 0, 0.5), fov: 42 };
    return {
        pos: new Vector3(d.x * 1.1 * k, 9.6, 12 + d.z * 0.4 * k),
        look: new Vector3(d.x * 0.55 * k, 0, -0.35 + d.z * 0.45 * k),
        fov: 41
    };
}
