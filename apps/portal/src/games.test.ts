import { describe, expect, it } from "vitest";
import { GAMES, matches, minutesText, playersText, type Game } from "./games";
import { plainList } from "./list";

const game = (over: Partial<Game> = {}): Game => ({
    slug: "sample",
    name: "Sample",
    line: "Roll and shout.",
    url: "https://sample.drdreo.com/",
    players: [2, 4],
    minutes: [5, 15],
    kind: "Dice",
    moods: ["loud"],
    landing: "#123456",
    ...over
});

describe("the list of games", () => {
    it("has every slug once", () => {
        expect(new Set(GAMES.map(({ slug }) => slug)).size).toBe(GAMES.length);
    });

    it.each(GAMES)(
        "$name is complete",
        ({ url, players: [least, most], minutes, landing, moods, line }) => {
            if (url) expect(url).toMatch(/^https:\/\/[\w.-]+\/$/);
            expect(least).toBeGreaterThan(0);
            expect(most ?? Infinity).toBeGreaterThanOrEqual(least);
            expect(minutes[1]).toBeGreaterThanOrEqual(minutes[0]);
            expect(landing).toMatch(/^#[\da-f]{6}$/);
            expect(moods.length).toBeGreaterThan(0);
            expect(line).not.toBe("");
        }
    );

    it("stands in the page as plain links, without the games that have no address", () => {
        const list = plainList();
        for (const { url, name } of GAMES) {
            if (url) expect(list).toContain(`<a href="${url}">${name}</a>`);
            else expect(list).not.toContain(`>${name}<`);
        }
    });
});

describe("matches", () => {
    it.each([
        ["no wish", {}, true],
        ["too few players", { players: 1 }, false],
        ["enough players", { players: 4 }, true],
        ["too many players", { players: 5 }, false],
        ["too little time", { minutes: 4 }, false],
        ["time for the shortest round", { minutes: 5 }, true],
        ["another kind", { kind: "Story" }, false],
        ["the right mood", { mood: "loud" }, true],
        ["another mood", { mood: "cosy" }, false],
        ["a part of the name in capitals", { text: "SAMP" }, true],
        ["a word of the line", { text: "shout" }, true],
        ["a word that is nowhere", { text: "chess" }, false],
        ["one wish that fits and one that does not", { players: 3, mood: "cosy" }, false]
    ] as const)("%s", (_, wish, expected) => {
        expect(matches(game(), wish)).toBe(expected);
    });

    it("takes any number of players when a game has no limit", () => {
        expect(matches(game({ players: [2, null] }), { players: 99 })).toBe(true);
    });
});

describe("texts", () => {
    it("says players and minutes like people do", () => {
        expect(playersText(game())).toBe("2 to 4");
        expect(playersText(game({ players: [2, null] }))).toBe("2 or more");
        expect(playersText(game({ players: [1, 1] }))).toBe("1");
        expect(minutesText(game())).toBe("5 to 15 min");
    });
});
