import type { GameEvent, State } from "../game/engine.ts";
import type { ClientMsg } from "../net/protocol.ts";
import type { Clock } from "./clock.ts";
import type { Rig } from "./rig.ts";
import type { Stage } from "./stage.ts";
import type { Vector3 } from "three";

/** What the audience currently sees. It runs behind the server while a throw is still in the air. */
export interface View extends State {
    lastDie: number | null;
    busy: boolean;
}

type EventOf<K extends GameEvent["type"]> = Extract<GameEvent, { type: K }>;
type Handler<E> = (e: E, ctx: Ctx) => void | Promise<void>;

export interface Seat {
    angle: number;
    /** On the floor plane, outside the table. */ pos: Vector3;
    /** Unit vector to the centre. */ inward: Vector3;
}

export interface Ctx {
    stage: Stage;
    rig: Rig;
    clock: Clock;
    view(): View;
    me(): string | null;
    /** My own seat is always nearest the camera (+Z). The rest follow clockwise in turn order. */
    seat(id: string): Seat;
    send(m: ClientMsg): void;
    /** Things acts hand to one another, e.g. `shared.die = mesh`. Always treat as optional. */
    shared: Record<string, any>;
}

/**
 * One slice of the show. Every specialist's work is an Act, so acts can be swapped or thrown away one by one.
 * The director plays server events one at a time and waits for every handler's promise before the next.
 */
export interface Act {
    name: string;
    init?(ctx: Ctx): void | Promise<void>;
    /** Jump straight to a state, no animation: first load, reconnect, or a tab that was asleep. */
    sync?(view: View, ctx: Ctx): void;
    /**
     * The view is already updated when these run, except for `rolled`: during `rolled` the die is in the air
     * and view.total is still the old count. `settled` fires with the same payload once it has landed.
     */
    on?: { [K in GameEvent["type"]]?: Handler<EventOf<K>> } & { settled?: Handler<EventOf<"rolled">> };
    signal?(from: string, kind: string, data: unknown, ctx: Ctx): void;
    update?(dt: number, t: number, ctx: Ctx): void;
    dispose?(ctx: Ctx): void;
}
