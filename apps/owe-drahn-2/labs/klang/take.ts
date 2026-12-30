import { Desk, HERE, knock, type HitOpts, type Material, type Place } from "./desk.ts";

export interface Who {
    id: string;
    me: boolean;
    /** 0..7 */ look: number;
    place: Place;
}
export interface Roll {
    die: number;
    before: number;
    total: number;
    counted: boolean;
    bust: boolean;
    power: number;
}
export type Phase = "lobby" | "playing" | "over";

/**
 * One way the whole game can sound. Every moment returns how many seconds the table should wait for it.
 * All three takes say the same two things in their own language, so a player learns it once:
 *   the die is N quick steps up, and the count is how high you end up.
 */
export abstract class Take {
    n = 0;
    phase: Phase = "lobby";
    protected calls = 0;
    constructor(readonly d: Desk) {}
    /** Called about 30 times a second, for anything that has to look ahead. */
    tick(_now: number) {}
    /** Jump to a count without a show. */
    abstract set(n: number, phase: Phase): void;
    /** The die touches something. Safe to call from a physics step, as often as you like. */
    hit(strength: number, material: Material, o: HitOpts = {}) {
        if (strength < 0.02 || this.d.live > 140) return;
        knock(this.d, strength, material, o);
        this.d.mark("hit", o.at ?? this.d.now(), strength);
    }
    /** When the die touches down, in seconds from now. The last one is where it lies still. */
    plan(power: number): number[] {
        const k = 0.88 + power * 0.3;
        return [0.3, 0.54, 0.69, 0.77].map(x => x * k);
    }
    abstract toss(w: Who, r: Roll, plan: number[]): void;
    abstract settle(w: Who, r: Roll): number;
    abstract owe(w: Who, from: number, lives: number): number;
    abstract turn(w: Who, why: "start" | "next" | "chosen"): number;
    abstract choose(from: Who, to: Who): number;
    abstract die(w: Who, lives: number, alive: number): number;
    abstract win(w: Who): number;
    abstract start(all: Who[]): number;
    ready(w: Who, _on: boolean) {
        knock(this.d, 0.5, "wood", { place: w.place });
    }
    join(w: Who) {
        this.ready(w, false);
    }
    /** I have been staring at my turn for a while. 1, 2, 3: less and less polite. */
    nudge(_level: number, _others: Who[]) {}
    /** Quieter the more often you have heard it, but never gone. */
    protected polite() {
        return 0.72 + 0.28 * Math.exp(-this.calls++ / 6);
    }
}
export const ME: Who = { id: "me", me: true, look: 0, place: HERE };
