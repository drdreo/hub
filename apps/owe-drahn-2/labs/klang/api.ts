/**
 * The whole thing in one object, for any prototype that wants to be heard:
 *
 *   import { klang } from "../klang/api.ts";
 *   const k = klang("a");                       // a Holz und Darm, b Pumpwerk, c Stimmen
 *   runLab({ extra: [k.act] });                 // every game event now has a sound and a buzz
 *   k.hit(0.7, "wood", { pan: 0.2 });           // from your physics step, strength 0..1
 *   k.mute(true);                               // remembered between visits
 *
 * It starts silent and wakes on the first tap or key.
 */
import type { Act, Ctx } from "../../src/stage/act.ts";
import { Desk, type Material, type RoomShape } from "./desk.ts";
import { HAND, Hands } from "./hands.ts";
import { Holz } from "./holz.ts";
import { Pump } from "./pump.ts";
import { Stimmen } from "./stimmen.ts";
import type { Roll, Take, Who } from "./take.ts";

export const ROOMS: Record<string, RoomShape> = {
    // A small panelled room, a boiler house, a vaulted cellar.
    a: { len: 0.75, bright: 0.5, early: [7, 11, 17, 23, 31], wet: 0.8 },
    b: { len: 1.0, bright: 0.65, early: [13, 21, 34], wet: 0.6 },
    c: { len: 1.05, bright: 0.42, early: [9, 14, 22, 29, 41], wet: 0.75 }
};
export const make = (id: string, d: Desk): Take =>
    id === "b" ? new Pump(d) : id === "c" ? new Stimmen(d) : new Holz(d);
export const room = (id: string) => ROOMS[id] ?? ROOMS.a!;

const KEY = "klang:mute";
const stored = () => {
    try {
        return localStorage.getItem(KEY) === "1";
    } catch {
        return false;
    }
};

export class Klang {
    desk: Desk;
    take: Take;
    readonly hands = new Hands();
    awake = false;
    muted = stored();
    /** Called whenever awake or muted changes. */ changed = () => {};
    private ac?: AudioContext;
    private ctx?: Ctx;
    private plans = new WeakMap<object, number[]>();
    private turnAt = 0;
    private nudged = 0;
    constructor(readonly id: string) {
        // Until the first tap we play to nobody: same code, same clockwork for the picture, no sound.
        const t0 = performance.now(),
            still = new OfflineAudioContext(2, 1, 44100);
        this.desk = new Desk(
            still,
            { ...room(id), len: 0.05 },
            () => this.ctx?.clock.t ?? (performance.now() - t0) / 1000
        );
        this.take = make(id, this.desk);
        const wake = () => void this.unlock();
        for (const e of ["pointerdown", "pointerup", "keydown", "touchend"])
            addEventListener(e, wake, { capture: true, passive: true });
        document.addEventListener("visibilitychange", () => {
            if (!this.ac) return;
            if (document.hidden) void this.ac.suspend();
            else void this.ac.resume();
        });
        setInterval(() => this.awake && this.take.tick(this.desk.now()), 40);
    }
    async unlock() {
        if (this.ac) {
            // Phone calls and lock screens stop the audio; the next tap brings it back.
            if (this.ac.state !== "running" && !document.hidden) await this.ac.resume().catch(() => {});
            return;
        }
        if (new URLSearchParams(location.search).has("manual")) return;
        const ac = (this.ac = new AudioContext({ latencyHint: "interactive" }));
        void ac.resume().catch(() => {});
        this.desk = new Desk(ac, room(this.id));
        this.desk.volume.gain.value = this.muted ? 0 : 1;
        const old = this.take;
        this.take = make(this.id, this.desk);
        this.take.set(old.n, old.phase);
        this.crowd();
        this.awake = true;
        this.changed();
    }
    mute(on = !this.muted) {
        this.muted = on;
        try {
            localStorage.setItem(KEY, on ? "1" : "0");
        } catch {
            /* private mode */
        }
        this.desk.volume.gain.setTargetAtTime(on ? 0 : 1, this.desk.ac.currentTime, 0.015);
        this.hands.on = !on;
        if (on) this.hands.stop();
        this.changed();
    }
    hit(
        strength: number,
        material: Material = "wood",
        o: { pan?: number; far?: number; size?: number } = {}
    ) {
        this.take.hit(strength, material, {
            place: { pan: o.pan ?? 0, far: o.far ?? 0 },
            size: o.size
        });
    }
    who(id: string): Who {
        const c = this.ctx!,
            s = c.seat(id).pos;
        return {
            id,
            me: id === c.me(),
            look: c.view().players.find(p => p.id === id)?.look ?? 0,
            place: { pan: (s.x / s.length()) * 0.75, far: Math.max(0, (1 - s.z / s.length()) / 2) }
        };
    }
    crew() {
        return this.ctx
            ? this.ctx
                  .view()
                  .players.filter(p => p.lives > 0)
                  .map(p => this.who(p.id))
            : [];
    }
    private crowd() {
        if (this.take instanceof Stimmen) this.take.seat(this.crew());
    }
    /** When this throw will touch down, in seconds after it left the hand. */
    plan(e: { throw: { power: number } }) {
        let p = this.plans.get(e);
        if (!p) this.plans.set(e, (p = this.take.plan(e.throw.power)));
        return p;
    }
    private wait(sec: number, c: Ctx) {
        return c.clock.wait(sec * 1000);
    }
    readonly act: Act = (() => {
        const k = this,
            r = (e: {
                die: number;
                before: number;
                total: number;
                counted: boolean;
                bust: boolean;
                throw: { power: number };
            }): Roll => ({ ...e, power: e.throw.power }),
            mine = (id: string) => id === k.ctx!.me();
        const act: Act = {
            name: "klang",
            init(c) {
                k.ctx = c;
                c.shared.klang = k;
            },
            sync(v) {
                k.crowd();
                k.take.set(v.total, v.phase);
                k.turnAt = v.turn === k.ctx!.me() ? k.ctx!.clock.t : 0;
                k.nudged = 0;
            },
            on: {
                joined(e) {
                    k.crowd();
                    k.take.join(k.who(e.id));
                },
                readied(e) {
                    k.take.ready(k.who(e.id), e.ready);
                },
                left: () => k.crowd(),
                async started(_e, c) {
                    k.take.phase = "playing";
                    k.crowd();
                    await k.wait(k.take.start(k.crew()), c);
                },
                rolled(e) {
                    k.turnAt = 0;
                    const plan = k.plan(e);
                    k.take.toss(k.who(e.id), r(e), plan);
                    if (mine(e.id)) k.hands.play("throw", HAND.throw(plan));
                },
                async settled(e, c) {
                    const d = k.take.settle(k.who(e.id), r(e));
                    if (mine(e.id) && !e.bust)
                        k.hands.play(
                            e.counted ? "count" : "free",
                            e.counted ? HAND.count(e.die, e.total) : HAND.free()
                        );
                    await k.wait(d, c);
                },
                async died(e, c) {
                    const w = k.who(e.id);
                    if (w.me) k.hands.play("die", HAND.die(e.livesLost));
                    const d = k.take.die(w, e.livesLost, e.alive);
                    k.crowd();
                    await k.wait(d, c);
                },
                async owed(e, c) {
                    k.turnAt = 0;
                    if (mine(e.id)) k.hands.play("owe", HAND.owe());
                    await k.wait(k.take.owe(k.who(e.id), e.from, e.lives), c);
                },
                async chose(e, c) {
                    if (mine(e.target)) k.hands.play("chosen", HAND.chosen());
                    await k.wait(k.take.choose(k.who(e.id), k.who(e.target)), c);
                },
                async turn(e, c) {
                    k.crowd();
                    if (mine(e.id)) {
                        k.turnAt = c.clock.t;
                        k.nudged = 0;
                        if (e.why !== "chosen") k.hands.play("turn", HAND.turn(k.take.n));
                    }
                    await k.wait(k.take.turn(k.who(e.id), e.why), c);
                },
                async over(e, c) {
                    k.turnAt = 0;
                    if (mine(e.winner)) k.hands.play("win", HAND.win());
                    await k.wait(k.take.win(k.who(e.winner)), c);
                    k.take.phase = "over";
                },
                reset() {
                    k.crowd();
                    k.take.set(0, "lobby");
                }
            },
            update(_dt, t, c) {
                k.take.tick(k.desk.now());
                // Still my turn after a good while: a hint, then a bigger one, then leave me alone.
                if (!k.turnAt || c.clock.rate > 1) return;
                const due = [11, 21, 33][k.nudged];
                if (due && t - k.turnAt > due) {
                    k.nudged++;
                    k.take.nudge(k.nudged, k.crew());
                    k.hands.play("nudge", HAND.nudge());
                }
            }
        };
        return act;
    })();
}
export const klang = (id: "a" | "b" | "c" | (string & {}) = "a") => new Klang(id);
