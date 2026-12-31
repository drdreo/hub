import { BOT_NAMES, botAction } from "../game/bots.ts";
import {
    allIn,
    LIMIT,
    newState,
    onlyBots,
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
/** Bets are kept outside, see Local in labs/drumherum/extras.ts. The table only waits for answers. */
export interface BetKeeper {
    /** Has somebody not answered yet? Call `goOn` when that changes. */ asking(): boolean;
    /** Whatever is still open is off. */ tooLate(): void;
    /** Everybody is ready and waits for an answer until then. null: not any more. */
    held(until: number | null): void;
}
interface Timers {
    turn: number | null;
    /** When the screens are done with the last move and the turn clock starts. */ from: number;
    reset: number | null;
    /** What a person who is there gets for this turn. */ full?: number;
    /** Until when an unanswered bet holds up a table that is ready. */ hold?: number | null;
    gone: Record<string, number>;
}

/** One table in this browser tab. The online twin is apps/gameserver/games/owe_drahn_2: keep their timings alike. */
export class RoomCore {
    /**
     * How long every screen needs to play an event before a bot or the turn clock may act. They are measured, see
     * src/moments/beats.ts. Any faster and the screens fall behind until they skip something.
     */
    static BEAT = {
        rolled: 2700,
        died: 1500,
        owed: 1300,
        chose: 600,
        turn: 500,
        started: 1800
    } as Record<string, number>;
    /** Below the danger zone the throw is short. */ static QUICK_ROLL = 1300;
    /** It kills, or the count stands on the limit. */ static BIG_ROLL = 3200;
    /** Once per move, for slow lines and phones. */ static AIR = 100;
    static beat = (e: { type: string; total?: number }) => {
        if (e.type !== "rolled") return RoomCore.BEAT[e.type] ?? 0;
        if (e.total! < OWE_MIN) return RoomCore.QUICK_ROLL;
        return e.total! >= LIMIT ? RoomCore.BIG_ROLL : RoomCore.BEAT.rolled!;
    };
    /** How long the screens are busy with the events of one move. */
    static show = (events: { type: string; total?: number }[]) => {
        const ms = events.reduce((sum, e) => sum + RoomCore.beat(e), 0);
        return ms && (ms + RoomCore.AIR) / RoomCore.rate;
    };
    /** Fast-forward for robots. */
    static rate = 1;
    /** How long a bot thinks. Quick while nothing can happen, and nervous as soon as something can. */
    static botTime = (s: State, rng: Rng) => {
        const [least, most] = s.choosing || s.total >= OWE_MIN ? [1000, 2500] : [300, 700];
        return (least + rng() * (most - least)) / RoomCore.rate / (onlyBots(s) ? RoomCore.HURRY : 1);
    };
    /** How much faster bots think when they are the only ones alive. */
    static HURRY = 4;
    static ANSWER_MS = 8_000;
    static TURN_MS = 30_000;
    static AWAY_TURN_MS = 6_000;
    /** To choose, for somebody who slept while their count was turned down. */ static ASLEEP_MS = 5_000;
    static LOBBY_GRACE_MS = 20_000;
    static RESET_MS = 9_000;

    bets?: BetKeeper;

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
        this.host.send(id, {
            t: "welcome",
            you: id,
            state: this.state,
            deadlineIn: this.deadlineIn(this.host.now())
        });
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
            // They keep their seat for as long as anybody who drops in the lobby.
            for (const id in T.gone) T.gone[id] = now + RoomCore.LOBBY_GRACE_MS;
            this.act({ type: "reset" });
        }
        if (T.turn !== null && T.turn <= now && this.state.turn) {
            const p = player(this.state, this.state.turn)!;
            T.turn = null;
            this.act(this.rules.bot(this.state, p.id, this.host.rng), undefined, !p.bot && p.connected);
        }
        this.goOn();
        this.schedule();
    }
    /** Start a round that everybody is ready for as soon as the last open bet is answered or too late. */
    goOn() {
        const now = this.host.now(),
            T = this.timers,
            ready = this.state.phase === "lobby" && allIn(this.state);
        if (T.hold && now >= T.hold) this.bets?.tooLate();
        const hold = ready && !!this.bets?.asking();
        if (hold !== !!T.hold) {
            T.hold = hold ? now + RoomCore.ANSWER_MS : null;
            this.bets?.held(T.hold);
            this.schedule();
        }
        if (ready && !hold) this.act({ type: "go" });
    }
    /** `slept`: the clock plays for somebody who is there. */
    private act(a: Action, asker?: string, slept = false) {
        const hold = this.state.phase !== "playing" && !!this.bets?.asking();
        let r;
        try {
            r = this.rules.step(this.state, hold ? ({ ...a, hold } as Action) : a, this.host.rng);
        } catch (e) {
            if (!(e instanceof RuleError)) throw e;
            if (asker) this.host.send(asker, { t: "error", message: e.message });
            return;
        }
        this.state = r.state;
        if (slept)
            for (const e of r.events)
                if (e.type === "rolled" || e.type === "owed" || e.type === "chose") e.slept = true;
        const now = this.host.now(),
            beat = RoomCore.show(r.events);
        if (r.events.some(e => e.type === "started")) this.timers.reset = null;
        else if (r.events.some(e => e.type === "over"))
            this.timers.reset = now + beat + RoomCore.RESET_MS / RoomCore.rate;
        this.setClock(a, r.events, now, beat, slept);
        this.host.send(null, {
            t: "update",
            events: r.events,
            state: this.state,
            deadlineIn: this.deadlineIn(now)
        });
        this.schedule();
        // Never after "go", which comes from there: if it did not start the round, asking again would never end.
        if (a.type !== "go" && (this.state.phase === "lobby" || this.timers.hold)) this.goOn();
    }
    private deadlineIn(now: number) {
        return this.timers.turn === null ? null : this.timers.turn - now;
    }
    /** The clock belongs to the turn: someone else joining, leaving or dropping does not restart it. */
    private setClock(a: Action, events: GameEvent[], now: number, beat: number, slept: boolean) {
        const p = player(this.state, this.state.turn),
            T = this.timers;
        if (!p) T.turn = null;
        else if (
            events.some(e => e.type === "turn") ||
            !["join", "leave", "ready", "connection"].includes(a.type)
        ) {
            T.from = now + beat;
            T.full = slept && this.state.choosing ? RoomCore.ASLEEP_MS : RoomCore.TURN_MS;
            T.turn =
                T.from +
                (p.bot
                    ? RoomCore.botTime(this.state, this.host.rng)
                    : p.connected
                      ? T.full
                      : RoomCore.AWAY_TURN_MS);
        } else if (a.type === "connection" && a.id === p.id)
            // Dropping shortens the turn. Coming back restores what was left of it, never more.
            T.turn = p.connected
                ? T.from + (T.full ?? RoomCore.TURN_MS)
                : Math.min(T.turn ?? Infinity, Math.max(now, T.from) + RoomCore.AWAY_TURN_MS);
    }
    private schedule() {
        const t = [
            this.timers.turn,
            this.timers.reset,
            this.timers.hold ?? null,
            ...Object.values(this.timers.gone)
        ].filter((x): x is number => x !== null);
        this.host.wake(t.length ? Math.min(...t) : null);
        this.host.save?.(this);
    }
}
