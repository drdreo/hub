// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Game } from "./games";

const game: Game = {
    slug: "sample",
    name: "Sample",
    line: "Roll and shout.",
    url: "https://sample.drdreo.com/",
    players: [2, 4],
    minutes: [5, 15],
    kind: "Dice",
    moods: ["loud"],
    landing: "#123456"
};
const LEFT = "portal:left";

/** The page as it is after a navigation of that type. Every test gets its own. */
async function pageAfter(type: NavigationTimingType) {
    vi.resetModules();
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([
        { toJSON: () => ({ type }) } as PerformanceEntry
    ]);
    return import("./dive");
}
const shownAgain = (persisted: boolean) =>
    dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(window, "stop").mockImplementation(() => undefined);
    vi.spyOn(history, "back").mockImplementation(() => undefined);
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    sessionStorage.clear();
    document.body.replaceChildren();
});

describe("approach", () => {
    it("is ready a moment after the game has loaded", async () => {
        const { approach } = await pageAfter("navigate");
        const way = approach(game);
        way.frame.dispatchEvent(new Event("load"));
        expect(way.isReady).toBe(false);
        vi.advanceTimersByTime(200);
        expect(way.isReady).toBe(true);
    });

    it("does not wait for ever for a game that never loads", async () => {
        const { approach } = await pageAfter("navigate");
        const way = approach(game);
        vi.advanceTimersByTime(11_900);
        expect(way.isReady).toBe(false);
        vi.advanceTimersByTime(200);
        expect(way.isReady).toBe(true);
    });

    it("takes the frame away on the way back", async () => {
        const { approach, retreat } = await pageAfter("navigate");
        approach(game);
        expect(document.querySelectorAll("iframe")).toHaveLength(1);
        retreat();
        expect(document.querySelectorAll("iframe")).toHaveLength(0);
    });
});

describe("the way back", () => {
    it.each([
        ["back_forward", true],
        ["reload", true],
        ["navigate", false]
    ] as const)("starts in the game after %s: %s", async (type, starts) => {
        sessionStorage.setItem(LEFT, game.slug);
        const { onReturn } = await pageAfter(type);
        const run = vi.fn();
        onReturn(run);
        expect(run.mock.calls).toEqual(starts ? [[game.slug, { instant: true }]] : []);
        expect(sessionStorage.getItem(LEFT)).toBeNull();
    });

    it("runs once when the browser has kept the page", async () => {
        const { land, onReturn } = await pageAfter("navigate");
        const run = vi.fn();
        onReturn(run);
        shownAgain(true);
        expect(run).not.toHaveBeenCalled();
        land(game);
        shownAgain(false);
        expect(run).not.toHaveBeenCalled();
        shownAgain(true);
        shownAgain(true);
        expect(run.mock.calls).toEqual([[game.slug, { instant: false }]]);
    });

    it("also works where the storage is forbidden", async () => {
        const forbidden = () => {
            throw new DOMException("denied", "SecurityError");
        };
        vi.stubGlobal("sessionStorage", {
            getItem: forbidden,
            setItem: forbidden,
            removeItem: forbidden,
            clear: () => undefined
        });
        const { land, onReturn } = await pageAfter("navigate");
        const run = vi.fn();
        onReturn(run);
        land(game);
        shownAgain(true);
        expect(run).toHaveBeenCalledOnce();
    });

    it("stays in the portal when somebody turns back before the real address answers", async () => {
        const { land, leave, onReturn } = await pageAfter("navigate");
        const run = vi.fn();
        onReturn(run);
        land(game);
        leave();
        expect(window.stop).toHaveBeenCalledOnce();
        expect(history.back).not.toHaveBeenCalled();
        expect(run.mock.calls).toEqual([[game.slug, { instant: false }]]);
        expect(sessionStorage.getItem(LEFT)).toBeNull();
    });
});
