/** Keeps the phone from falling asleep between two turns: from the first tap at a table until leaving it. */
export function awake(atTable: () => boolean) {
    let lock: WakeLockSentinel | null = null,
        wanted = false,
        asking = false;
    const ask = async () => {
        if (!wanted || lock || asking || document.hidden || !("wakeLock" in navigator)) return;
        asking = true;
        try {
            const got = await navigator.wakeLock.request("screen");
            // The browser takes it back whenever the page is hidden.
            got.addEventListener("release", () => lock === got && (lock = null));
            if (wanted) lock = got;
            else void got.release();
        } catch {
            /* Low battery or not allowed. The next tap tries again. */
        }
        asking = false;
    };
    const tap = () => {
            if (!atTable()) return;
            wanted = true;
            void ask();
        },
        seen = () => void ask();
    window.addEventListener("pointerdown", tap, { capture: true });
    document.addEventListener("visibilitychange", seen);
    return {
        /** Call it now and then: it lets go once nobody sits here any more. */
        check() {
            if (!wanted || atTable()) return;
            wanted = false;
            void lock?.release();
            lock = null;
        },
        stop() {
            wanted = false;
            void lock?.release();
            window.removeEventListener("pointerdown", tap, { capture: true });
            document.removeEventListener("visibilitychange", seen);
        }
    };
}
