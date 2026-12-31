/**
 * The way into a game and back. `box/` owns the picture, this file owns the loading and the browser.
 *
 *   warm(game)        on pointerdown, focus or hover: opens the connection only, loads nothing
 *   approach(game)    on the click: puts the real game into a frame at the very back of the page
 *   land(game)        at the end of the dive: "address" goes to the real address, "stay" keeps the frame
 *   onReturn(run)     runs when somebody comes back, also after a reload of the portal by the browser
 *   retreat()         takes the frame away, after a cancelled dive or after the way back
 */
import type { Game } from "./games";
import { memory } from "./memory";
import { query } from "./shown";

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * "address" is what the real page does: the frame is only for the dive, then the browser goes to the real
 * address. So invites, reload, sign-in, the keyboard and the back gesture work like in the game itself.
 * "stay" plays inside the frame. `?land=stay` is for tests.
 */
const landing: "address" | "stay" = query.get("land") === "stay" ? "stay" : "address";

const LEFT = "portal:left";
/** A page paints a moment after its load event, because the games draw themselves with JavaScript. */
const PAINT = 160;
/** After this the real address takes over, it can say best what is wrong. */
const PATIENCE = 12_000;
const slow = Number(query.get("slow") ?? 0);

export interface Approach {
    frame: HTMLIFrameElement;
    /** Settles when the game is on screen in the frame, or after PATIENCE. Never rejects. */
    ready: Promise<void>;
    readonly isReady: boolean;
}

let current: { slug: string; approach: Approach } | undefined;
/** The game the browser went to, also where the storage is forbidden and the browser keeps the page. */
let left: string | undefined;
let comeBack: ((slug: string, how: { instant: boolean }) => void) | undefined;

export function warm(game: Game) {
    if (!game.url || document.head.querySelector(`link[data-warm="${game.slug}"]`)) return;
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = new URL(game.url, location.href).origin;
    link.dataset["warm"] = game.slug;
    document.head.append(link);
}

/** The frame fills the window and sits below everything (z-index 0, `.game-frame`). Reveal it by opening what is above. */
export function approach(game: Game): Approach {
    if (current?.slug === game.slug) return current.approach;
    retreat();
    const frame = document.createElement("iframe");
    frame.className = "game-frame";
    frame.title = game.name;
    frame.allow = "autoplay; fullscreen; clipboard-write; screen-wake-lock";
    frame.tabIndex = -1;
    frame.inert = true;
    Object.assign(frame.style, {
        position: "fixed",
        inset: "0",
        width: "100%",
        height: "100%",
        border: "0",
        zIndex: "0",
        background: game.landing
    });
    let done = false;
    const ready = new Promise<void>(resolve => {
        const finish = () => {
            done = true;
            resolve();
        };
        const timer = setTimeout(finish, PATIENCE);
        frame.addEventListener("load", () => {
            clearTimeout(timer);
            setTimeout(finish, PAINT + slow);
        });
    });
    frame.src = game.url ?? "about:blank";
    document.body.prepend(frame);
    const approach: Approach = {
        frame,
        ready,
        get isReady() {
            return done;
        }
    };
    current = { slug: game.slug, approach };
    return approach;
}

export function retreat() {
    current?.approach.frame.remove();
    current = undefined;
    document.documentElement.style.background = "";
}

export function land(game: Game) {
    if (!game.url) return;
    if (landing === "address") {
        left = game.slug;
        memory.set(LEFT, left);
        // Browsers hold the last colour until the next page paints.
        document.documentElement.style.background = game.landing;
        location.assign(game.url);
        return;
    }
    const { frame } = approach(game);
    frame.inert = false;
    frame.tabIndex = 0;
    history.pushState({ portal: game.slug }, "");
    frame.focus();
}

/**
 * Out of a game that is on screen here. "stay" goes back in the history, the return itself runs in onReturn, also for
 * the back gesture. "address" is only here until the real address answers: the browser stays, and the box closes.
 */
export function leave() {
    if (landing === "stay") return history.back();
    const slug = left;
    if (!slug) return;
    window.stop();
    forget();
    comeBack?.(slug, { instant: false });
}
function forget() {
    left = undefined;
    memory.forget(LEFT);
}

/**
 * `instant` = the page was built anew, so the picture must start inside the game's world, at the first paint.
 * Call it once, as early as possible.
 */
export function onReturn(run: (slug: string, how: { instant: boolean }) => void) {
    comeBack = run;
    const from = memory.get(LEFT);
    forget();
    if (from && performance.getEntriesByType("navigation")[0]?.toJSON().type !== "navigate") {
        run(from, { instant: true });
    }
    addEventListener("pageshow", event => {
        const slug = memory.get(LEFT) ?? left;
        if (!event.persisted || !slug) return;
        forget();
        run(slug, { instant: false });
    });
    addEventListener("popstate", () => {
        if (landing === "stay" && current) run(current.slug, { instant: false });
    });
}
