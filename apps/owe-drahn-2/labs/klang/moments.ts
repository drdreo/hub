/** Every moment of the game as a little script. The buttons on the page and the measurements both play exactly these. */
import { HERE, type Material, type Place } from "./desk.ts";
import { ME, type Roll, type Take, type Who } from "./take.ts";

export const CREW: Who[] = [
    ME,
    { id: "w1", me: false, look: 1, place: { pan: -0.72, far: 0.5 } },
    { id: "w2", me: false, look: 2, place: { pan: 0, far: 1 } },
    { id: "w3", me: false, look: 3, place: { pan: 0.72, far: 0.5 } }
];
export type Wait = (sec: number) => Promise<void>;
export type Script = (t: Take, wait: Wait, crew: Who[]) => Promise<void>;

export const roll = (die: number, before: number, power = 0.6): Roll => {
    const counted = die !== 3,
        total = before + (counted ? die : 0);
    return { die, before, total, counted, bust: total > 15, power };
};
export async function throwIt(t: Take, wait: Wait, w: Who, r: Roll) {
    const plan = t.plan(r.power),
        now = t.d.now();
    t.toss(w, r, plan);
    strikes(t, w, plan, r.power, now);
    await wait(plan.at(-1)!);
    await wait(t.settle(w, r));
}
export function strikes(t: Take, w: Who, plan: number[], power: number, now: number, from = 0) {
    plan.forEach((dt, i) => {
        if (i < from) return;
        const k = i / Math.max(1, plan.length - 1),
            place: Place = { pan: w.place.pan * 0.6 * (1 - k), far: w.place.far * 0.6 * (1 - k) + 0.1 };
        t.hit((0.55 + power * 0.4) * 0.72 ** i, "wood", { at: now + dt, place });
    });
}
const s = (label: string, run: Script, n = 0) => ({ label, run, n });
/** `n` is the count before it happens. */
export const MOMENTS = {
    start: s("Start", async (t, w, c) => void (await w(t.start(c)))),
    roll1: s("Roll 1", (t, w, c) => throwIt(t, w, c[0]!, roll(1, t.n))),
    roll6: s("Roll 6", (t, w, c) => throwIt(t, w, c[0]!, roll(6, t.n > 9 ? 0 : t.n))),
    other: s("Someone rolls 4", (t, w, c) => throwIt(t, w, c[3]!, roll(4, t.n > 11 ? 0 : t.n)), 5),
    free: s("Free 3", (t, w, c) => throwIt(t, w, c[0]!, roll(3, t.n)), 8),
    near: s("Lands on 15", (t, w, c) => throwIt(t, w, c[0]!, roll(4, 11)), 11),
    myturn: s("Your turn", async (t, w, c) => void (await w(t.turn(c[0]!, "next"))), 8),
    theirturn: s("Their turn", async (t, w, c) => void (await w(t.turn(c[1]!, "next"))), 8),
    chosen: s("You are chosen", async (t, w, c) => {
        await w(t.choose(c[1]!, c[0]!));
        await w(t.turn(c[0]!, "chosen"));
    }),
    picks: s("Someone is chosen", async (t, w, c) => {
        await w(t.choose(c[0]!, c[3]!));
        await w(t.turn(c[3]!, "chosen"));
    }),
    owe: s("Owe drahn", async (t, w, c) => void (await w(t.owe(c[0]!, Math.max(10, t.n), 5))), 13),
    bust1: s(
        "Bust, 1 life",
        async (t, w, c) => {
            await throwIt(t, w, c[0]!, roll(5, 13));
            await w(t.die(c[0]!, 1, 3));
        },
        13
    ),
    bust6: s(
        "Bust, 6 lives",
        async (t, w, c) => {
            await throwIt(t, w, c[0]!, roll(5, 13));
            await w(t.die(c[0]!, 6, 3));
        },
        13
    ),
    win: s("You win", async (t, w, c) => void (await w(t.win(c[0]!)))),
    lose: s("Someone wins", async (t, w, c) => void (await w(t.win(c[2]!)))),
    nudge1: s("Waiting", async (t, w, c) => void (t.nudge(1, c), await w(0.4)), 6),
    nudge3: s("Waiting long", async (t, w, c) => void (t.nudge(3, c), await w(0.4)), 6)
};
export type MomentId = keyof typeof MOMENTS;
export const MATERIALS: Material[] = ["wood", "bone", "leather", "glass", "metal"];
export { HERE };
