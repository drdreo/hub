import { expect, it } from "vitest";
import { Local } from "./extras.ts";

const fall = (x: Local, id: string) =>
    x.act.on!.died!({ type: "died", id, total: 17, livesLost: 1, alive: 2 }, {} as never);

it("pays whoever of the two survives longer, and nobody else", () => {
    const x = new Local();
    x.offer("a", "b", 5);
    x.answer(x.bets.value[0]!.id, true);
    void fall(x, "c");
    expect(x.chips.value).toEqual({});
    void fall(x, "b");
    expect(x.chips.value).toEqual({ a: 5, b: -5 });
    expect(x.bets.value[0]!.status).toBe("won");
    // The winner's own death later changes nothing.
    void fall(x, "a");
    expect(x.chips.value).toEqual({ a: 5, b: -5 });
});

it("drops a question nobody answered in time", () => {
    const x = new Local();
    x.offer("a", "b", 5);
    void fall(x, "a");
    expect([x.bets.value[0]!.status, x.chips.value]).toEqual(["void", {}]);
});

it("allows one running bet per pair", () => {
    const x = new Local();
    x.offer("a", "b", 5);
    x.answer(x.bets.value[0]!.id, true);
    x.offer("b", "a", 10);
    x.offer("b", "c", 10);
    expect(x.bets.value.map(b => b.to)).toEqual(["b", "c"]);
});

it("tells the table about a new stake, but only in the lobby", () => {
    const x = new Local(),
        sent: unknown[] = [],
        view = { value: { phase: "lobby" } };
    x.bind({ d: { view, send: (m: unknown) => sent.push(m) } } as never);
    x.setStake(5);
    x.setStake(10);
    view.value.phase = "playing";
    x.setStake(25);
    expect([x.stake.value, sent]).toEqual([10, [{ t: "stake", amount: 10 }]]);
});
