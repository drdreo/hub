import { BOT_NAMES, botAction } from "../game/bots.ts";
import {
    newState,
    OWE_MIN,
    player,
    RuleError,
    step as coreStep,
    type Action,
    type GameEvent,
    type Rng,
    type State
} from "../game/engine.ts";
import type { ClientMsg, ServerMsg } from "./protocol.ts";

/** The rule set a table plays by. Labs can pass their own. */
export interface Rules {
    step: typeof coreStep;
    bot: typeof botAction;
}
export interface RoomHost {
    now(): number;
    rng: Rng;
    send(to: string | null, msg: ServerMsg): void;
    /** Call `tick` at this time. A later call replaces the earlier one. null = never. */
    wake(at: number | null): void;
    save?(room: RoomCore): void;
}
interface Timers {
    turn: number | null;
    /** When the screens are done with the last move and the turn clock starts. */ from: number;
    reset: number | null;
    gone: Record<string, number>;
}

/** One table in this browser tab. The online twin is apps/gameserver/games/owe_drahn_2: keep their timings alike. */
export class RoomCore {
    /** Time every screen needs to play the last beat before a bot or the turn clock may act. */
    static BEAT = {
        rolled: 3400,
        died: 2600,
        owed: 2400,
        chose: 900,
        turn: 700,
        started: 1800
    } as Record<string, number>;
    /** Rolls below the danger zone are quick on screen, so nobody has to wait for them. */
    static beat = (e: { type: string; total?: number }) =>
        e.type === "rolled" && e.total! < OWE_MIN ? 2200 : (RoomCore.BEAT[e.type] ?? 0);
    /** Fast-forward for robots. */
    static rate = 1;
    static TURN_MS = 45_000;
    static AWAY_TURN_MS = 6_000;
    static LOBBY_GRACE_MS = 20_000;
    static RESET_MS = 9_000;

    constructor(
        private host: RoomHost,
        public state: State = newState(),
        public timers: Timers = { turn: null, from: 0, reset: null, gone: {} },
        private rules: Rules = { step: coreStep, bot: botAction }
    ) {}

    connect(id: string, name: string) {
        delete this.timers.gone[id];
        if (player(this.state, id)) this.act({ type: "connection", id, connected: true });
        else if (this.state.phase === "lobby") this.act({ type: "join", id, name }, id);
        this.host.send(id, { t: "welcome", you: id, state: this.state });
        this.schedule();
    }
    disconnect(id: string) {
        if (!player(this.state, id)) return;
        this.timers.gone[id] = this.host.now() + RoomCore.LOBBY_GRACE_MS;
        this.act({ type: "connection", id, connected: false });
    }
    message(id: string, m: ClientMsg) {
        switch (m.t) {
            case "ready":
                return this.act({ type: "ready", id, ready: !!m.ready }, id);
            case "roll":
                return this.act({ type: "roll", id, throw: m.throw }, id);
            case "owe":
                return this.act({ type: "owe", id }, id);
            case "choose":
                return this.act({ type: "choose", id, target: String(m.target) }, id);
            case "leave":
                return this.act({ type: "leave", id }, id);
            case "addBot": {
                if (!player(this.state, id)) return;
                const name = BOT_NAMES.find(n => !this.state.players.some(p => p.name === n)) ?? "Bot";
                return this.act(
                    {
                        type: "join",
                        id: `bot-${Math.floor(this.host.rng() * 1e9).toString(36)}`,
                        name,
                        bot: true
                    },
                    id
                );
            }
            case "removeBot": {
                const bot = this.state.players.findLast(p => p.bot && (!m.target || p.id === m.target));
                if (bot && this.state.phase === "lobby") this.act({ type: "leave", id: bot.id }, id);
                return;
            }
            case "stake": // Local keeps the amount. Here it only matters who has to get ready again.
                return this.act({ type: "stake", id }, id);
            case "place":
            case "bet":
            case "answer":
            case "cancel":
                return; // Chips are kept outside: see Local in labs/drumherum/extras.ts
            case "signal":
                if (player(this.state, id))
                    this.host.send(null, {
                        t: "signal",
                        from: id,
                        kind: String(m.kind).slice(0, 24),
                        data: m.data
                    });
        }
    }
    tick() {
        const now = this.host.now(),
            T = this.timers;
        for (const [id, at] of Object.entries(T.gone)) {
            if (at > now) continue;
            delete T.gone[id];
            // Mid-round the seat stays and plays itself, so a dropped phone never ruins the game.
            if (this.state.phase === "lobby") this.act({ type: "leave", id });
            else T.gone[id] = now + RoomCore.LOBBY_GRACE_MS;
        }
        if (T.reset !== null && T.reset <= now) {
            T.reset = null;
            this.act({ type: "reset" });
        }
        if (T.turn !== null && T.turn <= now && this.state.turn) {
            const id = this.state.turn;
            T.turn = null;
            this.act(this.rules.bot(this.state, id, this.host.rng));
        }
        this.schedule();
    }
    private act(a: Action, asker?: string) {
        let r;
        try {
            r = this.rules.step(this.state, a, this.host.rng);
        } catch (e) {
            if (!(e instanceof RuleError)) throw e;
            if (asker) this.host.send(asker, { t: "error", message: e.message });
            return;
        }
        this.state = r.state;
        const now = this.host.now(),
            beat = r.events.reduce((ms, e) => ms + RoomCore.beat(e) / RoomCore.rate, 0);
        if (r.events.some(e => e.type === "over"))
            this.timers.reset = now + beat + RoomCore.RESET_MS / RoomCore.rate;
        this.setClock(a, r.events, now, beat);
        this.host.send(null, {
            t: "update",
            events: r.events,
            state: this.state,
            deadlineIn: this.timers.turn === null ? null : this.timers.turn - now
        });
        this.schedule();
    }
    /** The clock belongs to the turn: someone else joining, leaving or dropping does not restart it. */
    private setClock(a: Action, events: GameEvent[], now: number, beat: number) {
        const p = player(this.state, this.state.turn),
            T = this.timers;
        if (!p) T.turn = null;
        else if (
            events.some(e => e.type === "turn") ||
            !["join", "leave", "ready", "connection"].includes(a.type)
        ) {
            T.from = now + beat;
            T.turn =
                T.from +
                (p.bot
                    ? (700 + this.host.rng() * 900) / RoomCore.rate
                    : p.connected
                      ? RoomCore.TURN_MS
                      : RoomCore.AWAY_TURN_MS);
        } else if (a.type === "connection" && a.id === p.id)
            // Dropping shortens the turn. Coming back restores what was left of it, never more.
            T.turn = p.connected
                ? T.from + RoomCore.TURN_MS
                : Math.min(T.turn ?? Infinity, Math.max(now, T.from) + RoomCore.AWAY_TURN_MS);
    }
    private schedule() {
        const t = [this.timers.turn, this.timers.reset, ...Object.values(this.timers.gone)].filter(
            (x): x is number => x !== null
        );
        this.host.wake(t.length ? Math.min(...t) : null);
        this.host.save?.(this);
    }
}
