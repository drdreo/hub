import type { Act, Ctx } from "../../src/stage/act.ts";
import type { runLab } from "../../src/labs/lab.ts";
import { BETS_CLOSE, type Local } from "./extras.ts";
import { pick } from "./shared.tsx";

/** Bots with opinions. They heckle, throw things, offer bets and, once dead, bet on the living. */
export function barflies(x: Local, lab: () => ReturnType<typeof runLab>): Act {
    let quiet = 0;
    const bots = (ctx: Ctx, not?: string) => ctx.view().players.filter(p => p.bot && p.id !== not);
    const speak = (
        ctx: Ctx,
        chance: number,
        from: string | undefined,
        kind: "say" | "toss",
        k: string,
        to?: string,
        wait = 250 + Math.random() * 500
    ) => {
        if (!from || Math.random() > chance || ctx.clock.t < quiet) return;
        quiet = ctx.clock.t + 1.3;
        void ctx.clock
            .wait(wait)
            .then(() => lab().room.room.message(from, { t: "signal", kind, data: { k, to } }));
    };
    const any = (ctx: Ctx, not?: string) => {
        const xs = bots(ctx, not);
        return xs.length ? pick(xs).id : undefined;
    };
    const offer = (ctx: Ctx) => {
        const from = any(ctx),
            me = ctx.view().players.find(p => p.id === ctx.me());
        if (!from || !me?.lives || x.bets.value.some(b => b.to === me.id && b.status === "open"))
            return;
        if (!ctx.view().players.find(p => p.id === from)?.lives) return;
        x.offer(from, me.id, pick([1, 5, 5, 10]));
        const id = x.bets.value[x.bets.value.length - 1]?.id;
        // Nobody waits forever for an answer.
        if (id) void ctx.clock.wait(14_000).then(() => x.cancel(id));
    };
    return {
        name: "barflies",
        init(ctx) {
            const answered = new Set<string>();
            x.bets.subscribe(() => {
                for (const b of x.bets.value) {
                    if (b.status !== "open" || answered.has(b.id)) continue;
                    if (!ctx.view().players.some(p => p.bot && p.id === b.to)) continue;
                    answered.add(b.id);
                    void ctx.clock
                        .wait(900 + Math.random() * 1200)
                        .then(() =>
                            x.answer(b.id, ctx.view().total < BETS_CLOSE && Math.random() < 0.75)
                        );
                }
            });
            if (!new URLSearchParams(location.search).has("idle"))
                void ctx.clock.wait(2500).then(() => ctx.view().phase === "lobby" && offer(ctx));
        },
        on: {
            settled(e, ctx) {
                if (e.die === 3 && e.before >= BETS_CLOSE)
                    speak(ctx, 0.8, any(ctx, e.id), "say", "glick", e.id, 100);
            },
            turn(e, ctx) {
                const v = ctx.view();
                if (v.total >= 12)
                    speak(ctx, 0.5, any(ctx, e.id), "say", pick(["trau", "nix", "owe"]), e.id);
                else if (v.total >= BETS_CLOSE) speak(ctx, 0.25, any(ctx, e.id), "say", "trau", e.id);
                if (v.total >= BETS_CLOSE) return;
                // They bet against each other too, so there is always something to watch.
                const alive = v.players.filter(p => p.lives),
                    a = pick(alive),
                    b = pick(alive);
                if (Math.random() < 0.14 && a.id !== b.id && a.bot && b.bot)
                    x.offer(a.id, b.id, pick([1, 5, 10]));
                if (Math.random() < 0.08) offer(ctx);
            },
            died(e, ctx) {
                if (Math.random() < 0.55)
                    speak(
                        ctx,
                        1,
                        any(ctx, e.id),
                        "toss",
                        pick(["tomato", "tomato", "rose"]),
                        e.id,
                        150
                    );
                else speak(ctx, 0.9, any(ctx, e.id), "say", pick(["baba", "mahl", "oida"]), e.id, 150);
            },
            owed(e, ctx) {
                if (Math.random() < 0.7)
                    speak(ctx, 0.7, any(ctx, e.id), "say", pick(["feig", "geh"]), e.id, 150);
                else speak(ctx, 0.7, any(ctx, e.id), "toss", "knodl", e.id, 150);
            },
            chose(e, ctx) {
                if (ctx.view().players.some(p => p.bot && p.id === e.target))
                    speak(ctx, 0.8, e.target, "say", Math.random() < 0.7 ? "dank" : "oida", e.id, 100);
            },
            reset(_e, ctx) {
                void ctx.clock.wait(2500).then(() => ctx.view().phase === "lobby" && offer(ctx));
            }
        }
    };
}
