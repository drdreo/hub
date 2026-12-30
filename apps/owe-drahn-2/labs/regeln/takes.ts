import type { House } from "./rules.ts";

export interface Take {
    house: House;
    name: string;
    /** The whole rule, as a player reads it. */ line: string;
}
export const TAKES: Record<string, Take> = {
    a: {
        house: { throwIt: "anyone" },
        name: "Schmeiß weiter",
        line: "From 10 up, burn a life to throw the count at someone as it is, instead of turning it down."
    },
    b: {
        house: { ghosts: true },
        name: "Die Toten drehen mit",
        line: "From 10 up the dead still get a turn: crank it up by one or leave it. If the next player dies, they're back with one life."
    },
    c: {
        house: { push: "swap" },
        name: "Aufdrahn",
        line: "Survive a roll to 10 or more and you may roll again. Survive that and you swap lives with someone who has more."
    },
    // Ideas the numbers killed. Not in the gallery, but playable by address: ?v=steal and so on.
    steal: {
        house: { push: "steal" },
        name: "Killed: steal",
        line: "Survive a roll to 10 or more and you may roll again. Survive that and you steal a life."
    },
    point: {
        house: { push: "point" },
        name: "Killed: point",
        line: "Survive a roll to 10 or more and you may roll again. Survive that and you pick who plays on at that count."
    },
    fifteen: {
        house: { exact: true },
        name: "Killed: exactly 15",
        line: "Leave the count on exactly 15 and everyone else loses a life, but never their last."
    },
    haunt: {
        house: { haunt: true },
        name: "Killed: haunt",
        line: "When you die you haunt one player. If they die too, you're back with one life, once per round."
    },
    inherit: {
        house: { inherit: true },
        name: "Killed: last words",
        line: "When you die, you point at someone, and they play on at the count you died from."
    },
    up: {
        house: { throwIt: "up" },
        name: "Killed: throw upwards",
        line: "From 10 up, burn a life to throw the count at someone who has more lives than you."
    }
};
