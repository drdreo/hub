import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { arrive, climb } from "./beats.ts";
import { AGAIN, call, TITLE } from "./call.ts";
import { obituary, onlyAThree } from "./words.ts";

describe("the death notice", () => {
    it("does the sum and counts what was not used", () => {
        expect(obituary({ die: 6, before: 11 }, 5)).toEqual({
            sum: "11 + 6 = 17.",
            rule: "Over 15 is dead.",
            unused: "Five lives unused."
        });
    });
    it("does not rub it in when it was the last life", () => {
        expect(obituary({ die: 1, before: 15 }, 1).unused).toBeNull();
    });
});

describe("the one after fifteen", () => {
    it("hears about the other way out only while they can pay for it", () => {
        expect(onlyAThree(null, 2)).toEqual({
            line: "Only a 3 saves you",
            small: "or a life: owe drahn"
        });
        expect(onlyAThree(null, 1).small).toBeNull();
        expect(onlyAThree("Resi", 4)).toEqual({ line: "Only a 3 saves Resi", small: null });
    });
});

describe("the count climbs", () => {
    it("longer for more and slower where it gets dangerous", () => {
        expect(climb(0, 6)).toBeGreaterThan(climb(0, 1));
        expect(climb(13, 15)).toBeGreaterThan(climb(3, 5));
        expect(arrive(9, 15)).toBeLessThan(climb(9, 15));
    });
});

describe("your turn calls you", () => {
    const vibrate = vi.fn();
    beforeEach(() => {
        vi.stubGlobal("document", { title: "Owe Drahn 2" });
        vi.stubGlobal("navigator", { vibrate });
        vibrate.mockClear();
    });
    afterEach(() => void vi.unstubAllGlobals());
    it("once at first, again after a while of silence, and then gives up", () => {
        const c = call();
        c.begin(100);
        expect(document.title).toBe(TITLE);
        expect(vibrate).toHaveBeenCalledTimes(1);
        for (let t = 100; t < 145; t += 0.1) c.update(t, false);
        expect(vibrate).toHaveBeenCalledTimes(1 + AGAIN.length);
        c.end();
        expect(document.title).toBe("Owe Drahn 2");
        c.update(200, false);
        expect(vibrate).toHaveBeenCalledTimes(1 + AGAIN.length);
    });
    it("not while I am holding the cup", () => {
        const c = call();
        c.begin(0);
        for (let t = 0; t < 12; t += 0.1) c.update(t, t > 5);
        expect(vibrate).toHaveBeenCalledTimes(1);
        for (let t = 12; t < 21; t += 0.1) c.update(t, false);
        expect(vibrate).toHaveBeenCalledTimes(2);
    });
});
