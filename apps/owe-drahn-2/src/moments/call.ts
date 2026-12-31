/** Your turn calls you, because you are looking at your friends and not at the phone. */
import { STRIKES, strike } from "../stage/audio.ts";

export const TITLE = "Du bist dran!";
/** Seconds of silence after which it knocks again. The turn itself ends after 45. */
export const AGAIN = [8, 20];
/** Browsers only allow it after a touch, and complain loudly before that. */
export function buzz(pattern: number | number[]) {
    if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(pattern);
}
/** Two knuckles on the table. Nothing else in the game sounds like it. */
export function knuckles(power = 0.45, pan = 0) {
    strike(STRIKES.knuckle, power, pan);
    strike(STRIKES.knuckle, Math.min(1, power * 1.15), pan, 0.17);
}
export function call() {
    const quiet = document.title;
    let since: number | null = null,
        next = 0;
    return {
        /** `loud`: with a knock. When the cup was pushed over here, that was the knock. */
        begin(t: number, loud = true) {
            since = t;
            next = 0;
            document.title = TITLE;
            if (!loud) return;
            knuckles();
            buzz([60, 40, 120]);
        },
        end() {
            if (since === null) return;
            since = null;
            document.title = quiet;
        },
        get on() {
            return since !== null;
        },
        /** `busy`: I am doing something, or the table is. */
        update(t: number, busy: boolean) {
            if (since === null) return;
            if (busy) {
                since = t;
                next = 0;
            } else if (next < AGAIN.length && t - since > AGAIN[next]!) {
                next++;
                // Louder, and one more: somebody is getting impatient.
                knuckles(1);
                strike(STRIKES.knuckle, 1, 0, 0.34);
                buzz([90, 50, 90, 50, 220]);
            }
        }
    };
}
