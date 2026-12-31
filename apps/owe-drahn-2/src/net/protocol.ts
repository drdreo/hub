import type { GameEvent, State, Throw } from "../game/engine.ts";
import type { Extras, Watcher } from "./extras.ts";

export type ClientMsg =
    /** In the lobby, or after a round for the next one. That starts as soon as everybody who is there is ready. */
    | { t: "ready"; ready: boolean }
    | { t: "roll"; throw?: Throw }
    | { t: "owe" }
    | { t: "choose"; target: string }
    | { t: "addBot" }
    /** Without a target the last bot goes. */
    | { t: "removeBot"; target?: string }
    /** Chips per round and player. Only in the lobby. */
    | { t: "stake"; amount: number }
    /** Where this table plays: an id from src/places, "tour", or "" to let its name decide. Only in the lobby. */
    | { t: "place"; place: string }
    | { t: "bet"; target: string; amount: number }
    | { t: "answer"; bet: string; yes: boolean }
    | { t: "cancel"; bet: string }
    | { t: "leave" }
    /** Cosmetic, relayed to everyone and not stored: emotes, dice being shaken, aiming. */
    | { t: "signal"; kind: string; data?: unknown };

/** A table as somebody sees it who has the link but no seat. */
export interface Peek {
    phase: State["phase"];
    players: { name: string; look: number; bot: boolean; connected: boolean; alive: boolean }[];
    watching: Watcher[];
}

export type ServerMsg =
    /** `key` is sent only to its owner. Whoever joins with it gets that seat back. */
    | {
          t: "welcome";
          /** Empty while only watching. */ you: string;
          state: State;
          /** As in an update. An older server does not send it. */ deadlineIn?: number | null;
          key?: string;
          extras?: Extras;
      }
    | {
          t: "update";
          events: GameEvent[];
          state: State;
          /** ms left for the current move */ deadlineIn: number | null;
          /** What the chips look like once the event at index `at` has played. */
          extras?: { at: number; extras: Extras }[];
      }
    | { t: "extras"; extras: Extras }
    | { t: "signal"; from: string; kind: string; data?: unknown }
    | { t: "error"; message: string };
