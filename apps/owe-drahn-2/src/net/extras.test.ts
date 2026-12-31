import { expect, it, vi } from "vitest";
import { Local } from "../../labs/drumherum/extras.ts";
import { newState, type GameEvent } from "../game/engine.ts";
import type { Ctx } from "../stage/act.ts";
import { localRoom } from "./client.ts";
import { Online, type Extras } from "./extras.ts";
import type { ClientMsg, ServerMsg } from "./protocol.ts";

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
    const got: ServerMsg[] = [],
        sent: ClientMsg[] = [];
    let say: (m: ServerMsg) => void = () => {};
    const x = new Online(
        m => got.push(m),
        undefined,
        (_code, _me, on) => {
            say = on;
            return { send: m => void sent.push(m), close: () => {} };
        }
    );
    x.sit("Resi", 3, "semmel-dackel");
    const ctx = {} as Ctx;
    return {
        x,
        got,
        sent,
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

it("asks the server for everything about chips", () => {
    const { x, sent } = table();
    x.setStake(10);
    x.propose("s2", 5);
    x.answer("bet1", false);
    x.answer("bet2", true);
    x.cancel("bet3");
    expect(sent).toEqual([
        { t: "stake", amount: 10 },
        { t: "bet", target: "s2", amount: 5 },
        { t: "answer", bet: "bet1", yes: false },
        { t: "answer", bet: "bet2", yes: true },
        { t: "cancel", bet: "bet3" }
    ]);
});

it("shows chips and bets again after coming back", () => {
    const { x, say, got } = table(),
        bets = [{ id: "bet1", from: "a", to: "b", amount: 5, status: "on" as const }],
        back: ServerMsg = {
            t: "welcome",
            you: "a",
            state: newState(),
            extras: { stake: 25, chips: { a: 7 }, bets }
        };
    say(back);
    expect([x.stake.value, x.chips.value, x.bets.value]).toEqual([25, { a: 7 }, bets]);
    expect(got).toEqual([back]);
});

it("clears the bets of the last round when the next one starts without a lobby", () => {
    const x = new Local(),
        ctx = { view: () => ({ players: [{ id: "a" }, { id: "b" }] }) } as unknown as Ctx,
        started = { type: "started", first: "a", round: 1 } as const;
    x.offer("a", "b", 5);
    x.answer(x.bets.value[0]!.id, true);
    void x.act.on!.started!(started, ctx);
    expect(x.bets.value).toHaveLength(1);
    void x.act.on!.died!(died, ctx);
    void x.act.on!.over!(over, ctx);
    expect(x.bets.value[0]!.status).toBe("won");
    void x.act.on!.started!({ ...started, round: 2 }, ctx);
    expect([x.bets.value, x.chips.value]).toEqual([[], { a: 10, b: -10 }]);
});

it("shows who is watching, and how long the table waits by the clock of this device", () => {
    vi.useFakeTimers({ now: 50_000 });
    const { x, say, play } = table(),
        watching = [{ name: "Zenzi", look: 7 }];
    say({ t: "extras", extras: { ...chips(1), watching, wait: { for: "answer", left: 8000 } } });
    expect([x.watching.value, x.wait.value]).toEqual([watching, { for: "answer", until: 58_000 }]);
    // The screens play the end for a while. That does not give anybody more time.
    say(
        update([died, over], [{ at: 1, extras: { ...chips(6), wait: { for: "ready", left: 14_000 } } }])
    );
    vi.advanceTimersByTime(5000);
    play(died);
    expect(x.wait.value).toMatchObject({ for: "answer" });
    play(over);
    expect([x.watching.value, x.wait.value]).toEqual([[], { for: "ready", until: 64_000 }]);
    x.leave();
    expect(x.wait.value).toBeNull();
    vi.useRealTimers();
});

it("holds the start of a table in this tab until a bet is answered", () => {
    const x = new Local(),
        { room } = localRoom("Resi", () => {}, { bots: 1 }),
        view = { value: { phase: "lobby" } };
    x.bind({ d: { view }, room: { room } } as never);
    x.offer("me", room.state.players[1]!.id, 5);
    room.message("me", { t: "ready", ready: true });
    expect(room.state.phase).toBe("lobby");
    expect(x.wait.value).toMatchObject({ for: "answer" });
    x.answer(x.bets.value[0]!.id, true);
    expect([room.state.phase, x.wait.value, x.bets.value[0]!.status]).toEqual(["playing", null, "on"]);
    room.message("me", { t: "leave" });
});
