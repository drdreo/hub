import { describe, expect, it } from "vitest";
import { newState, type State } from "../../game/engine.ts";
import type { Bet } from "../../net/extras.ts";
import {
    after,
    betWith,
    bill,
    fact,
    gossip,
    kills,
    locked,
    missed,
    queue,
    riding,
    spoken,
    victims,
    whoIsIn
} from "./rules.ts";

/** "Resi:3" is Resi with three lives. The id is the name. */
const table = (who: string, more: Partial<State> = {}): State => ({
    ...newState(),
    phase: "playing",
    round: 1,
    players: who.split(" ").map((w, look) => {
        const [name = "", lives = "6"] = w.split(":");
        return {
            id: name,
            name,
            look,
            lives: Number(lives),
            bot: false,
            connected: true,
            ready: false,
            wins: 0
        };
    }),
    ...more
});
const ids = (ps: { id: string }[]) => ps.map(p => p.id).join(" ");
const bet = (from: string, to: string, amount: number, status: Bet["status"]): Bet => ({
    id: from + to,
    from,
    to,
    amount,
    status
});

describe("what kills", () => {
    it.each([
        [0, []],
        [9, []],
        [10, [6]],
        [13, [4, 5, 6]],
        // A 3 is free even here.
        [15, [1, 2, 4, 5, 6]]
    ])("at %i", (count, dice) => expect(kills(count)).toEqual(dice));
});

describe("turn order", () => {
    const s = table("Me Resi:0 Sepp Vroni Franzl", { turn: "Vroni" });
    it("starts with whoever rolls and ends with the dead", () =>
        expect(ids(queue(s))).toBe("Vroni Franzl Me Sepp Resi"));
    it.each([
        ["Franzl", "then you"],
        ["Vroni", "then Franzl, then you"],
        ["Sepp", "then Vroni and 1 more, then you"]
    ])("when %s rolls it is %s", (turn, line) => expect(after({ ...s, turn }, "Me")).toBe(line));
    it("does not promise a turn to the dead", () => expect(after(s, "Resi")).toBe("then Franzl"));
    it("offers the weakest first, and never me or the dead", () =>
        expect(ids(victims(table("Me Resi:3 Sepp:0 Vroni:1 Franzl:3", { turn: "Me" }), "Me"))).toBe(
            "Vroni Resi Franzl"
        ));
});

describe("owe drahn", () => {
    it("says why not", () => {
        expect(locked(6, 4)?.long).toBe("Only from 10. You're at 6.");
        expect(locked(13, 1)?.long).toContain("last life");
        expect(locked(13, 2)).toBeNull();
    });
});

describe("for the ears", () => {
    const s = table("Me:4 Resi", { turn: "Me", total: 13 });
    it("tells everything a look would", () =>
        expect(spoken(s, 13, "Me")).toBe("Your turn. Count 13. 4, 5 and 6 kill. 4 lives."));
    it("keeps quiet when it is somebody else", () => expect(spoken(s, 13, "Resi")).toBe(""));
});

describe("bets", () => {
    const bets = [
        bet("Me", "Resi", 10, "on"),
        bet("Sepp", "Me", 5, "on"),
        bet("Resi", "Sepp", 1, "on"),
        bet("Me", "Vroni", 5, "declined")
    ];
    it("finds mine, from either side", () => {
        expect(betWith(bets, "Me", "Resi")?.amount).toBe(10);
        expect(betWith(bets, "Me", "Sepp")?.amount).toBe(5);
        expect(betWith(bets, "Me", "Vroni")).toBeUndefined();
        expect(betWith(bets, "Me", "Me")).toBeUndefined();
        expect(riding(bets, "Me")).toBe(15);
    });
    it("comes to the same as the chips on the server", () => {
        const o = { me: "Me", players: 4, stake: 5, name: (id: string) => id };
        expect(
            bill({ ...o, fallen: ["Sepp", "Me", "Vroni"], bets: [bet("Resi", "Me", 10, "won")] })
        ).toEqual({
            lines: [
                { what: "Stake", n: -5 },
                { what: "Bet with Resi", n: -10 }
            ],
            total: -15,
            place: "third of four"
        });
        // Reopened the link after two were dead: nobody can say who of them was first.
        const late = bill({ ...o, fallen: ["Sepp", "Me"], early: ["Sepp", "Me"], bets: [] });
        expect([late.place, late.total]).toEqual(["", -o.stake]);
        const won = bill({
            ...o,
            fallen: ["Sepp", "Vroni", "Resi"],
            bets: [bet("Me", "Sepp", 5, "won")]
        });
        expect([won.total, won.place]).toEqual([20, "last one standing"]);
    });
    it("only gossips about others", () =>
        expect(
            gossip([bet("Resi", "Sepp", 5, "lost"), bet("Me", "Resi", 1, "won")], "Me", x => x)
        ).toEqual(["Sepp took 5 off Resi."]));
});

describe("between rounds and below", () => {
    it("counts who is there and in", () => {
        const s = table("Me Resi Sepp", { phase: "over" });
        s.players[1]!.ready = true;
        expect(whoIsIn(s)).toBe("1 of 3 is in");
        s.players[2]!.connected = false;
        expect(whoIsIn(s)).toBe("1 of 2 is in");
    });
    it("gives the dead a fact", () =>
        expect(fact(table("Me:0 Resi:3 Sepp:5 Vroni:1"))).toBe("3 still alive, 9 lives between them"));
});

describe("while you were gone", () => {
    const was = table("Me:6 Resi:3 Sepp:2", { total: 10 });
    it("says nothing about nothing", () => expect(missed(was, structuredClone(was), "Me")).toBe(""));
    it("lists what it cost whom", () =>
        expect(missed(was, table("Me:6 Resi:2 Sepp:0", { total: 10 }), "Me")).toBe(
            "While you were gone: Resi lost a life, Sepp died. You have 6."
        ));
    it("does not compare lives across rounds", () =>
        expect(missed(was, table("Me:6 Resi:5 Sepp:6", { round: 2, total: 0 }), "Me")).toBe(
            "While you were gone: a new round started. You have 6."
        ));
    it("knows who won", () =>
        expect(
            missed(was, table("Me:0 Resi:3 Sepp:0", { phase: "over", winner: "Resi", total: 10 }), "Me")
        ).toBe("While you were gone: Resi won the round, you died, Sepp died."));
});
