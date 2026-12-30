import { expect, it } from "vitest";
import { newState, type GameEvent } from "../game/engine.ts";
import type { Ctx } from "../stage/act.ts";
import { Online, type Extras } from "./extras.ts";
import type { ServerMsg } from "./protocol.ts";

const chips = (n: number): Extras => ({ stake: 5, chips: { a: n }, bets: [] });
const died = { type: "died", id: "b", total: 17, livesLost: 1, alive: 1 } as const,
    over = { type: "over", winner: "a" } as const;
const update = (events: GameEvent[], extras?: { at: number; extras: Extras }[]): ServerMsg => ({
    t: "update",
    events,
    state: newState(),
    deadlineIn: null,
    extras
});

function table() {
    const got: ServerMsg[] = [];
    let say: (m: ServerMsg) => void = () => {};
    const x = new Online(
        m => got.push(m),
        undefined,
        (_code, _me, on) => {
            say = on;
            return { send: () => {}, close: () => {} };
        }
    );
    x.sit("Resi", 3, "semmel-dackel");
    const ctx = {} as Ctx;
    return {
        x,
        got,
        say: (m: ServerMsg) => say(m),
        old: () => say,
        play: (e: typeof died | typeof over) =>
            void (e.type === "died" ? x.act.on!.died!(e, ctx) : x.act.on!.over!(e, ctx)),
        jump: () => x.act.sync!({} as never, ctx)
    };
}

it("keeps a payout back until the audience has seen why", () => {
    const { x, say, play } = table();
    say({ t: "extras", extras: chips(1) });
    expect(x.chips.value).toEqual({ a: 1 });
    say(
        update(
            [died, over],
            [
                { at: 0, extras: chips(6) },
                { at: 1, extras: chips(11) }
            ]
        )
    );
    // Later news knows the result too.
    say({ t: "extras", extras: chips(12) });
    expect(x.chips.value).toEqual({ a: 1 });
    play(died);
    expect(x.chips.value).toEqual({ a: 6 });
    play(over);
    expect(x.chips.value).toEqual({ a: 12 });
});

it("shows everything at once when the show skips ahead", () => {
    const { x, say, jump } = table();
    say(update([died], [{ at: 0, extras: chips(6) }]));
    jump();
    expect(x.chips.value).toEqual({ a: 6 });
});

it("clears the table on leaving and no longer listens to it", () => {
    const { x, say, old, got } = table(),
        late = old();
    say({ t: "extras", extras: chips(6) });
    x.leave();
    expect(x.chips.value).toEqual({});
    expect(got.at(-1)).toMatchObject({ t: "welcome", you: "" });
    late({ t: "extras", extras: chips(9) });
    expect(x.chips.value).toEqual({});
});
