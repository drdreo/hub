import type { Act, Ctx } from "../../src/stage/act.ts";
import type { runLab } from "../../src/labs/lab.ts";
import { BETS_CLOSE, type Local } from "./extras.ts";
import { pick } from "./shared.tsx";

/** Bots with opinions. They heckle, throw things, and bet against you and each other. */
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
        const id = x.offer(from, me.id, pick([1, 5, 5, 10]));
        // Nobody waits forever for an answer.
        if (id) void ctx.clock.wait(14_000).then(() => x.cancel(id));
    };
    /** Two living bots bet against each other, so the dead have something to watch. */
    const sideShow = (ctx: Ctx) => {
        const pair = bots(ctx)
            .filter(p => p.lives)
            .sort(() => Math.random() - 0.5);
        if (pair.length < 2) return;
        const [a, b] = [pair[0]!.id, pair[1]!.id];
        if (x.bets.value.some(o => o.status === "on" && [o.from, o.to].every(i => i === a || i === b)))
            return;
        const id = x.offer(a, b, pick([1, 5, 10]));
        if (id) void ctx.clock.wait(1200).then(() => x.answer(id, true));
    };
    return {
        name: "barflies",
        init(ctx) {
            let answered = "";
            x.bets.subscribe(() => {
                const mine = x.bets.value.find(
                    b =>
                        b.status === "open" &&
                        b.from === ctx.me() &&
                        ctx.view().players.some(p => p.bot && p.id === b.to)
                );
                if (!mine || mine.id === answered) return;
                answered = mine.id;
                void ctx.clock
                    .wait(900 + Math.random() * 1200)
                    .then(() => x.answer(mine.id, Math.random() < 0.75));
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
                if (Math.random() < 0.12) sideShow(ctx);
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
