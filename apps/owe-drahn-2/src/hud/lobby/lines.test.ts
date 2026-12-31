import { describe, expect, it } from "vitest";
import { nearest, readWord } from "../../../labs/drumherum/words.ts";
import { PLACES, TOUR } from "../../places/index.ts";
import {
    chipsOn,
    columns,
    invitedBy,
    news,
    owesAnswer,
    readInvitedBy,
    readyLabel,
    shareText,
    standing,
    whoIsThere
} from "./lines.ts";
import { hear, told } from "./told.ts";

const p = (id: string, ready = false) => ({
    ...{ id, ready, name: id[0]!.toUpperCase() + id.slice(1) },
    ...{ bot: false, connected: true, look: 0, lives: 6, wins: 0 }
});

describe("the stake", () => {
    it("names whoever changed it, and says what a yes means now", () => {
        expect(news({ from: "resi", about: "stake" }, "Resi", 10, "")).toBe(
            "Resi made it 10 chips. Still in?"
        );
        expect(readyLabel(false, 10, true)).toBe("Passt, 10 chips");
        expect(readyLabel(false, 1, true)).toBe("Passt, 1 chip");
        expect(readyLabel(false, 0, true)).toBe("Passt, for free");
    });
    it("is not mentioned on the button as long as nobody touched it", () =>
        expect(readyLabel(false, 5, false)).toBe("Passt, I'm in"));
});

it("says where somebody else wants to go", () => {
    const to = (place: string) => news({ from: "resi", about: "place" }, "Resi", 5, place);
    expect(to(PLACES[0]!.id)).toBe(`Resi says: off to the ${PLACES[0]!.name}.`);
    expect(to(TOUR)).toBe("Resi ordered a Beisltour.");
    expect(to("")).toBe("Resi lets the name decide.");
});

it("only listens to what others changed", () => {
    told.value = null;
    hear("me", "stake", "me");
    hear("resi", "toss", "me");
    expect(told.value).toBeNull();
    hear("resi", "stake", "me");
    expect(told.value).toEqual({ from: "resi", about: "stake" });
});

it("says who holds things up", () => {
    const say = (...players: ReturnType<typeof p>[]) => standing(players, "me");
    expect(say(p("me"))).toBe("You need somebody to lose against.");
    expect(say(p("me"), p("resi"))).toBe("Nobody is ready yet.");
    expect(say(p("me"), p("resi", true))).toBe("Everybody is waiting for you.");
    expect(say(p("me"), p("resi", true), p("sepp"))).toBe("1 of 3 are ready.");
    expect(say(p("me", true), p("resi"), p("sepp"))).toBe("Waiting for Resi and Sepp.");
    expect(say(p("me", true), p("a"), p("b"), p("c"))).toBe("Waiting for 3 slowpokes.");
    expect(say(p("me", true), p("resi", true))).toBe("Here we go.");
});

describe("an invitation", () => {
    it("carries who sent it", () => {
        expect(readInvitedBy(invitedBy(3, "Resi"))).toEqual({ look: 3, name: "Resi" });
        expect(readInvitedBy(invitedBy(12, "Hans-Peter"))).toEqual({ look: 12, name: "Hans-Peter" });
        expect(shareText("Resi")).toBe("One die. Over 15 you're dead. Resi kept you a seat.");
    });
    it("does without, when somebody played with the link", () => {
        for (const bad of [null, "", "Resi", "3-", "3-  ", "-Resi", "333-Resi"])
            expect(readInvitedBy(bad)).toBeNull();
        expect(readInvitedBy(`1-${"x".repeat(99)}`)!.name).toHaveLength(16);
    });
    it("says how many are there, if anybody knows", () => {
        expect(whoIsThere(undefined)).toBe("One seat is yours.");
        expect(whoIsThere(null)).toBe("One seat is yours.");
        expect(whoIsThere({ count: 0, away: true })).toContain("gone for a moment");
        expect(whoIsThere({ count: 1 })).toBe("One is there already, waiting.");
        expect(whoIsThere({ count: 4 })).toBe("4 are there already. One seat is yours.");
    });
    it("says who they are, and when they are busy", () => {
        const at = (phase: "lobby" | "playing", ...names: string[]) =>
            whoIsThere({
                count: names.length,
                peek: {
                    phase,
                    watching: [],
                    players: [
                        { name: "Sepp", look: 9, bot: true, connected: true, alive: true },
                        ...names.map((name, look) => ({
                            ...{ name, look, bot: false },
                            ...{ connected: true, alive: true }
                        }))
                    ]
                }
            });
        expect(at("lobby", "Resi")).toBe("Resi is there already, waiting.");
        expect(at("lobby", "Resi", "Flo")).toBe("Resi and Flo are waiting.");
        expect(at("lobby", "Resi", "Flo", "Lena", "Jo")).toBe("Resi, Flo and 2 more are waiting.");
        expect(at("playing", "Resi", "Flo")).toContain("They're mid-round.");
    });
});

describe("bets", () => {
    const bet = (id: string, from: string, to: string, status: "open" | "on" | "declined") => ({
        ...{ id, from, to, status },
        amount: 5
    });
    it("lie on both mats with the same mark once they are on", () => {
        const all = [
            bet("1", "a", "b", "declined"),
            bet("2", "a", "b", "on"),
            bet("3", "c", "a", "on"),
            bet("4", "c", "b", "open")
        ];
        expect(chipsOn("a", all)).toEqual([
            { id: "2", mark: 0, amount: 5, against: "b" },
            { id: "3", mark: 1, amount: 5, against: "c" }
        ]);
        expect(chipsOn("c", all).map(c => c.mark)).toEqual([1]);
        expect(owesAnswer(all, id => id.toUpperCase())).toBe("B still owes C an answer.");
        expect(owesAnswer(all.slice(0, 3), id => id)).toBe("");
    });
});

describe("a word written wrong", () => {
    it("leads to the table they meant", () => {
        expect(readWord("knodl-wotschen")).toBeNull();
        expect(nearest("knodl-wotschen")).toBe("Knödl-Watschn");
        expect(nearest("Strudel Dakel")).toBe("Strudl-Dackel");
    });
    it("is not guessed from nothing", () => {
        for (const raw of ["", "nope", "hello-world", "knödl"]) expect(nearest(raw)).toBeNull();
    });
});

it("keeps up to ten tiles in two rows on a short phone", () => {
    for (let n = 1; n <= 10; n++) expect(Math.ceil(n / columns(n)[0]!)).toBeLessThanOrEqual(2);
});
