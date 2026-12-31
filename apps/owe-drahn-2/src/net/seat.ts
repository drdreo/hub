import { roomId } from "./server.ts";

/** The secret that gives us our seat back, as this browser keeps it. */
interface Kept {
    key: string;
    /** The tab that sits there. */ tab: string;
    /** When it last heard from the table. */ seen: number;
}
/** After this long nobody expects us any more: better ask first who is still there. */
const FRESH = 10 * 60_000;
const TAB = Math.random().toString(36).slice(2);
const name = (code: string) => `od2:seat:${roomId(code)}`;
/**
 * One seat per browser, so opening the link again leads back to it. With ?guest the seat belongs to the tab,
 * for two people on one device.
 */
const guest = () => new URLSearchParams(globalThis.location?.search).has("guest");
const store = () => (guest() ? sessionStorage : localStorage);

function read(code: string): Kept | null {
    try {
        const k = JSON.parse(store().getItem(name(code)) ?? "null") as Kept | null;
        return k?.key ? k : null;
    } catch {
        return null;
    }
}
/** Did this browser sit at that table a moment ago, say before a reload or in another tab? */
export const hasSeat = (code: string, now = Date.now()) => {
    const k = read(code);
    return !!k && now - k.seen < FRESH;
};

export function seatAt(code: string, tab = TAB) {
    // Private mode may forget everything. The line can still drop and come back.
    let last: Kept | null = read(code);
    const write = (k: Kept) => {
        last = k;
        try {
            store().setItem(name(code), JSON.stringify(k));
        } catch {
            /* private mode */
        }
    };
    return {
        key: () => last?.key ?? "",
        /** Sit here, with a new key or the one we have. Any other tab in this seat hears it. */
        take(key = last?.key) {
            if (key) write({ key, tab, seen: Date.now() });
        },
        /** Still here. Cheap enough for every message. */
        seen() {
            if (last && Date.now() - last.seen > 10_000) write({ ...last, seen: Date.now() });
        },
        drop() {
            last = null;
            try {
                store().removeItem(name(code));
            } catch {
                /* private mode */
            }
        },
        /** Another tab of this browser sat down in our seat. Returns how to stop listening. */
        onTaken(tell: () => void) {
            const hear = (e: StorageEvent) => {
                if (e.key !== name(code) || !e.newValue || guest()) return;
                const now = read(code);
                if (now && now.tab !== tab) tell();
            };
            globalThis.addEventListener?.("storage", hear);
            return () => globalThis.removeEventListener?.("storage", hear);
        }
    };
}
