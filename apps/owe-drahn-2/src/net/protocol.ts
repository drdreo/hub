import type { GameEvent, State, Throw } from "../game/engine.ts";

export type ClientMsg =
    | { t: "ready"; ready: boolean }
    | { t: "roll"; throw?: Throw }
    | { t: "owe" }
    | { t: "choose"; target: string }
    | { t: "addBot" }
    | { t: "removeBot" }
    | { t: "leave" }
    /** Cosmetic, relayed to everyone and not stored: emotes, dice being shaken, aiming. */
    | { t: "signal"; kind: string; data?: unknown };

export type ServerMsg =
    /** `key` is sent only to its owner. Whoever joins with it gets that seat back. */
    | { t: "welcome"; you: string; state: State; key?: string }
    | {
          t: "update";
          events: GameEvent[];
          state: State;
          /** ms left for the current move */ deadlineIn: number | null;
      }
    | { t: "signal"; from: string; kind: string; data?: unknown }
    | { t: "error"; message: string };
