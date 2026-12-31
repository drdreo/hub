import { describe, expect, it, vi } from "vitest";
import type { Approach } from "../dive";
import type { Inside } from "./inside";
import { Way } from "./way";

// Both need a canvas, the way itself is only numbers.
vi.mock("./ink", () => ({ wearOff: vi.fn() }));
vi.mock("./inside", () => ({ DEEP: 1 }));

const inside = {
    world: {
        door: { after: 0, x: 0, y: 0, r: 0.3, shape: () => [-1, -1, 1, -1, 1, 1, -1, 1] },
        layers: [{ z: 1 }]
    },
    peek: { hole: [0, 0, 0.3] }
} as unknown as Inside;

function start(isReady: boolean) {
    const game = { isReady };
    const way = new Way(inside, { x: 40, y: 90, r: 20 }, { x: 0, y: 0, r: 100 }, 390, 844);
    way.game = game as Approach;
    return { way, game };
}
/** Steps until something happens, at most for that many seconds. */
function run(way: Way, seconds: number) {
    for (let i = 0; i < seconds * 60; i++) {
        const now = way.step(1 / 60);
        if (now) return now;
    }
    return undefined;
}

describe("the way into a game", () => {
    it("waits in front of the closed door until the game is ready, then goes in", () => {
        const { way, game } = start(false);
        expect(run(way, 20)).toBeUndefined();
        expect(way.open).toBe(0);
        game.isReady = true;
        expect(run(way, 3)).toBe("there");
        expect(way.way).toBeCloseTo(way.end);
    });

    it.each([0.1, 0.4, 0.8, 1.1])("comes home when it turns back after %s seconds", seconds => {
        const { way } = start(true);
        expect(run(way, seconds)).toBeUndefined();
        way.turnBack();
        expect(run(way, 3)).toBe("home");
        expect(way.lift).toBe(0);
        expect(way.slide).toBe(0);
    });

    it("comes home from inside of the game", () => {
        const { way } = start(true);
        way.atEnd();
        expect(run(way, 3)).toBe("home");
    });
});
