export type Ease = (x: number) => number;
export const ease = {
    linear: (x: number) => x,
    inOut: (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2),
    out: (x: number) => 1 - (1 - x) ** 3,
    in: (x: number) => x ** 3,
    back: (x: number) => 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2,
    bounce: (x: number) => {
        const n = 7.5625,
            d = 2.75;
        if (x < 1 / d) return n * x * x;
        if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
        if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
        return n * (x -= 2.625 / d) * x + 0.984375;
    }
} satisfies Record<string, Ease>;

/** All show timing runs on this clock, not on setTimeout, so slow motion and frame-exact captures just work. */
export class Clock {
    t = 0;
    /** 1 = real time. Set lower for slow motion. */ scale = 1;
    /** Fast-forward for robots and tests. Leave it alone; use `scale` for effects. */
    rate = 1;
    private jobs = new Set<{
        from: number;
        ms: number;
        fn: (k: number) => void;
        ease: Ease;
        done: () => void;
    }>();
    tick(realDt: number) {
        const dt = realDt * this.scale * this.rate;
        this.t += dt;
        for (const j of [...this.jobs]) {
            const k = Math.min(1, ((this.t - j.from) * 1000) / j.ms);
            if (k < 0) continue;
            j.fn(j.ease(k));
            if (k >= 1) {
                this.jobs.delete(j);
                j.done();
            }
        }
        return dt;
    }
    /** fn gets 0..1 eased. Resolves at the end. */
    tween(ms: number, fn: (k: number) => void, e: Ease = ease.inOut, delay = 0): Promise<void> {
        return new Promise(done =>
            this.jobs.add({ from: this.t + delay / 1000, ms: Math.max(1, ms), fn, ease: e, done })
        );
    }
    wait(ms: number) {
        return this.tween(ms, () => {}, ease.linear);
    }
}
