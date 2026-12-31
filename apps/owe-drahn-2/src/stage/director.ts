import { Cell } from "../cell.ts";
import { Vector3 } from "three";
import { newState, START_LIVES, type GameEvent, type State } from "../game/engine.ts";
import type { ClientMsg, ServerMsg } from "../net/protocol.ts";
import type { Act, Ctx, Seat, View } from "./act.ts";
import { Clock } from "./clock.ts";
import { Rig } from "./rig.ts";
import { Stage, TABLE, type Quality } from "./stage.ts";

const toView = (s: State, lastDie: number | null = null): View => ({
    ...structuredClone(s),
    lastDie,
    busy: false
});

/** Turns the server's event stream into a show: one event at a time, each act gets to finish its beat. */
export class Director {
    readonly view = new Cell<View>(toView(newState()));
    readonly me = new Cell<string | null>(null);
    readonly deadline = new Cell<number | null>(null);
    readonly error = new Cell<string | null>(null);
    readonly stage: Stage;
    readonly clock = new Clock();
    readonly rig: Rig;
    readonly ctx: Ctx;
    send: (m: ClientMsg) => void = () => {};
    private queue: { events: GameEvent[]; state: State }[] = [];
    private playing = false;
    /** False until every act's init has finished. */
    private live = false;
    private ready: Promise<void>;
    private epoch = 0;
    private last = 0;
    constructor(
        el: HTMLElement,
        readonly acts: Act[],
        opts: { quality?: Quality; manual?: boolean } = {}
    ) {
        this.stage = new Stage(el, opts.quality);
        this.rig = new Rig(this.stage.camera, this.clock);
        const ctx: Ctx = (this.ctx = {
            stage: this.stage,
            rig: this.rig,
            clock: this.clock,
            shared: {},
            view: () => this.view.value,
            me: () => this.me.value,
            seat: id => this.seat(id),
            send: m => this.send(m)
        });
        this.ready = (async () => {
            for (const a of acts) await a.init?.(ctx);
            this.live = true;
            this.sync();
        })();
        if (!opts.manual)
            this.stage.renderer.setAnimationLoop(ms => {
                const dt = Math.min(this.clock.rate > 1 ? 0.1 : 0.05, (ms - this.last) / 1000);
                this.last = ms;
                this.frame(dt);
            });
    }
    frame(realDt: number) {
        const dt = this.clock.tick(realDt);
        if (this.live) for (const a of this.acts) a.update?.(dt, this.clock.t, this.ctx);
        this.rig.update(dt, this.clock.t);
        if (!this.stage.covered) this.stage.composer.render(realDt);
    }
    receive(m: ServerMsg) {
        if (m.t === "welcome") {
            this.me.value = m.you;
            // The clock of another table says nothing about this one.
            this.deadline.value = m.deadlineIn == null ? null : Date.now() + m.deadlineIn;
            this.jump(m.state);
        } else if (m.t === "update") {
            this.deadline.value = m.deadlineIn === null ? null : Date.now() + m.deadlineIn;
            this.queue.push({ events: m.events, state: m.state });
            // Fell behind (hidden tab, long freeze): cut to the present instead of replaying old news.
            if (this.queue.length > 4 || document.hidden) this.jump(m.state);
            else void this.play();
        } else if (m.t === "signal")
            for (const a of this.acts) a.signal?.(m.from, m.kind, m.data, this.ctx);
        else if (m.t === "error") {
            this.error.value = m.message;
            setTimeout(() => {
                // Something else may be wrong by now.
                if (this.error.value === m.message) this.error.value = null;
            }, 2600);
        }
    }
    private jump(s: State) {
        this.queue = [];
        this.epoch++;
        this.playing = false;
        this.view.value = toView(s, this.view.value.lastDie);
        void this.ready.then(() => this.sync());
    }
    private sync() {
        this.clock.scale = 1;
        for (const a of this.acts) a.sync?.(this.view.value, this.ctx);
    }
    private patch(p: Partial<View>) {
        this.view.value = { ...this.view.value, ...p };
    }
    private async play() {
        if (this.playing) return;
        this.playing = true;
        const epoch = this.epoch;
        await this.ready;
        while (this.queue.length && epoch === this.epoch) {
            const { events, state } = this.queue.shift()!;
            this.patch({ busy: true });
            for (const e of events) {
                await this.fire(e, state);
                if (epoch !== this.epoch) return;
            }
            this.view.value = toView(state, this.view.value.lastDie);
        }
        if (epoch === this.epoch) this.playing = false;
    }
    /** Play one event. Public so labs can trigger any moment by hand. */
    async fire(e: GameEvent, next?: State) {
        const v = this.view.value,
            set = (id: string, p: object) => v.players.map(x => (x.id === id ? { ...x, ...p } : x));
        switch (e.type) {
            case "joined":
                if (next) this.patch({ players: structuredClone(next.players) });
                break;
            case "left":
                this.patch({ players: v.players.filter(p => p.id !== e.id) });
                break;
            case "readied":
                this.patch({ players: set(e.id, { ready: e.ready }) });
                break;
            case "started":
                this.patch({
                    phase: "playing",
                    total: 0,
                    lastDie: null,
                    winner: null,
                    round: e.round,
                    players: v.players.map(p => ({ ...p, lives: START_LIVES }))
                });
                break;
            case "died":
                this.patch({ total: 0, players: set(e.id, { lives: 0 }) });
                break;
            case "owed":
                this.patch({ total: 0, choosing: true, players: set(e.id, { lives: e.lives }) });
                break;
            case "turn":
                this.patch({ turn: e.id, choosing: false });
                break;
            case "over":
                this.patch({ phase: "over", turn: null, winner: e.winner, total: 0 });
                break;
            case "reset":
                if (next) this.view.value = toView(next);
                break;
        }
        await this.each(e.type, e);
        if (e.type === "rolled") {
            this.patch({ total: e.total, lastDie: e.die });
            await this.each("settled", e);
        }
    }
    private async each(type: string, e: GameEvent) {
        const all = Promise.all(
            this.acts.map(async a => {
                try {
                    await (a.on as any)?.[type]?.(e, this.ctx);
                } catch (err) {
                    console.error(`[${a.name}] ${type}`, err);
                }
            })
        );
        // A stuck act must never stall the table.
        await Promise.race([all, this.clock.wait(7000).then(() => {})]);
    }
    private seat(id: string): Seat {
        const ps = this.view.value.players,
            mine = Math.max(
                0,
                ps.findIndex(p => p.id === this.me.value)
            );
        const i = Math.max(
                0,
                ps.findIndex(p => p.id === id)
            ),
            n = Math.max(1, ps.length);
        const angle = Math.PI / 2 + (((i - mine + n) % n) / n) * Math.PI * 2;
        const inward = new Vector3(-Math.cos(angle), 0, -Math.sin(angle));
        return { angle, pos: inward.clone().multiplyScalar(-TABLE.seatRadius), inward };
    }
}
