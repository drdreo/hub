import { expect, it } from "vitest";
import { pickTake } from "./take.ts";

const takes = { a: () => "a", b: () => "b" };

it("picks a take by its id", () => expect(pickTake(takes, "b")()).toBe("b"));

it.each(["", "z", "constructor", "toString", "__proto__"])("falls back to the first take for %j", id =>
    expect(pickTake(takes, id)()).toBe("a")
);
