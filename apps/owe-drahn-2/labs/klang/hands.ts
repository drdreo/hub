/** What my phone does in my hand. Only ever for my own moments. Patterns are [on, off, on, off, ...] in ms. */
export const HAND = {
    /** The die on the table, as I threw it. Offsets in seconds. */
    throw: (plan: number[]) => {
        const out: number[] = [12];
        let at = 12;
        plan.forEach((s, i) => {
            const on = Math.round([34, 22, 14, 10][i] ?? 10),
                gap = Math.max(12, Math.round(s * 1000 - at));
            out.push(gap, on);
            at += gap + on;
        });
        return out;
    },
    /** One tick per pip, each a little longer, so 6 on a high count is felt as 6. */
    count: (die: number, total: number) =>
        Array.from({ length: die * 2 - 1 }, (_, i) =>
            i % 2 ? 34 : Math.round(7 + (total - die + i / 2 + 1) * 1.5)
        ),
    free: () => [10, 120, 10, 120, 10],
    /** Two knuckles. From 10 up, a heartbeat after them. */
    turn: (n: number) => (n >= 10 ? [22, 80, 34, 240, 14, 90, 26] : [20, 80, 32]),
    chosen: () => [30, 420, 90],
    /** Turned down: the same buzz, thinner and thinner. */
    owe: () => [70, 14, 56, 20, 44, 28, 33, 38, 24, 50, 16, 64, 10, 80, 6],
    /** The snap, a gap, then every life I still had. */
    die: (lives: number) => [
        lives > 1 ? 260 : 120,
        190,
        ...Array.from({ length: lives * 2 - 1 }, (_, i) => (i % 2 ? 110 : 52 - i * 2))
    ],
    win: () => [40, 60, 40, 60, 40, 60, 180],
    nudge: () => [16, 110, 16]
};

export class Hands {
    on = true;
    last: { at: number; name: string; pattern: number[] } = { at: -1e9, name: "", pattern: [] };
    play(name: string, pattern: number[]) {
        if (!this.on) return;
        this.last = { at: performance.now(), name, pattern };
        try {
            // Browsers refuse before the first tap, and iPhones have no such thing at all.
            if (navigator.userActivation?.hasBeenActive ?? true) navigator.vibrate?.(pattern);
        } catch {
            /* not here */
        }
    }
    stop() {
        try {
            navigator.vibrate?.(0);
        } catch {
            /* not here */
        }
    }
}
