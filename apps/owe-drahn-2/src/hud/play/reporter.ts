/** Writes everything down for the news line, and has the front page ready when the last one falls. */
import { recap, type Who } from "../../../labs/drumherum/recap.ts";
import { OWE_MIN, type GameEvent, type State } from "../../game/engine.ts";
import type { TableExtras } from "../../net/extras.ts";
import type { Act, View } from "../../stage/act.ts";
import type { Desk } from "./desk.ts";
import { betWith, bill, gossip, list, missed } from "./rules.ts";

/** Shorter than this nobody was really gone. */
const GONE = 4000;

export function reporter(desk: Desk, x: TableExtras): Act {
    let log: GameEvent[] = [],
        heckles: Record<string, number> = {},
        stamps = 0,
        round = 0,
        /** Who sat there when the round began. */ began: string[] = [],
        /** Dead already when we came in the middle of a round: nobody told us in which order. */ early: string[] =
            [],
        fallen: string[] = [],
        /** What this phone last saw before it was gone. */ seen: { at: number; s: State } | null =
            null;
    const people = new Map<string, Who>(),
        paid = new Set<string>(),
        /** What the dead say about the next roll. */ said = new Map<string, boolean>();
    let undertakers: Record<string, { right: number; all: number }> = {};
    const name = (id: string) => people.get(id)?.name ?? "Somebody";
    const meet = (v: View) => {
        for (const p of v.players) people.set(p.id, { id: p.id, name: p.name, look: p.look });
    };
    const note = (e: GameEvent, line?: string) => {
        log.push(e);
        if (line) desk.news.value = line;
    };
    /** The clock moved for somebody who sat there and said nothing. */
    const asleep = (e: { id: string; slept?: true }) =>
        e.slept ? `${name(e.id)} was asleep. The table ` : "";
    /** "Gustl rolls at 13. Your 10 are on this." */
    const onThis = (id: string, count: number, me: string | null) => {
        const b = me && count >= OWE_MIN ? betWith(x.bets.value, me, id) : undefined;
        return b ? `${name(id)} rolls at ${count}. Your ${b.amount} are on this.` : "";
    };
    const forget = () => {
        said.clear();
        if (desk.calls.value.now) desk.calls.value = { ...desk.calls.value, now: null };
    };
    const leave = (v: View) => {
        if (!seen && v.players.length && v.phase !== "lobby")
            seen = { at: Date.now(), s: structuredClone(v) };
    };
    const back = (v: View, me: string | null) => {
        if (!seen) return;
        const { at, s } = seen;
        seen = null;
        if (Date.now() - at > GONE) desk.missed.value = missed(s, v, me ?? "");
    };
    /** Stamps what my bets paid when somebody died or walked out. All of them at once: dead, I may lose several. */
    const pay = (me: string | null) => {
        const mine = x.bets.value.filter(
            b => (b.status === "won" || b.status === "lost") && !paid.has(b.id)
        );
        for (const b of mine) paid.add(b.id);
        const sides = mine
            .filter(b => b.from === me || b.to === me)
            .map(b => ({
                n: (b.status === "won") === (b.from === me) ? b.amount : -b.amount,
                who: name(b.from === me ? b.to : b.from)
            }));
        if (!sides.length) return;
        const n = sides.reduce((sum, s) => sum + s.n, 0),
            who = sides.length > 2 ? `${sides.length} of them` : list(sides.map(s => s.who));
        desk.stamp.value = {
            n,
            why: n > 0 ? `You outlived ${who}` : `${who} outlived you`,
            key: ++stamps
        };
    };
    return {
        name: "reporter",
        init(ctx) {
            x.link?.subscribe(() => {
                if (x.link!.value === "retrying") leave(ctx.view());
            });
            // A phone in a pocket keeps its line for a while, but sees nothing.
            document.addEventListener("visibilitychange", () => {
                if (document.hidden) leave(ctx.view());
                else if (x.link?.value !== "retrying") back(ctx.view(), ctx.me());
            });
        },
        // The show jumped: what was settled on the way is no news any more.
        sync: (v, ctx) => {
            meet(v);
            // Another round is on, or we left: nobody needs yesterday's paper over the controls.
            if (v.phase === "playing" || !v.players.length) desk.paper.value = null;
            desk.moved.value = false;
            forget();
            desk.news.value = v.phase === "playing" ? `Round ${v.round}.` : "";
            paid.clear();
            for (const b of x.bets.value) if (b.status === "won" || b.status === "lost") paid.add(b.id);
            // The paper about this round has holes now.
            if (v.phase === "playing" && v.round !== round) {
                round = v.round;
                began = v.players.map(p => p.id);
                early = v.players.filter(p => !p.lives).map(p => p.id);
                // Whoever left before we came is not at the table any more, but their stake is.
                for (let i = (x.antes?.value ?? 0) - began.length; i > 0; i--) {
                    began.push(`left ${i}`);
                    early.push(`left ${i}`);
                }
                fallen = [];
                log = [];
                heckles = {};
                undertakers = {};
            }
            for (const id of began)
                if (
                    !fallen.includes(id) &&
                    v.phase === "playing" &&
                    !v.players.find(p => p.id === id)?.lives
                )
                    fallen.push(id);
            if (!document.hidden) back(v, ctx.me());
        },
        signal: (from, kind, data, ctx) => {
            if (kind === "say" || kind === "toss") heckles[from] = (heckles[from] ?? 0) + 1;
            const k = (data as { dies?: unknown; roll?: unknown } | undefined) ?? {};
            // Too late does not count, and neither does it for the living.
            if (kind === "call" && typeof k.dies === "boolean" && k.roll === ctx.view().rolls) {
                if (!ctx.view().players.find(p => p.id === from)?.lives) said.set(from, k.dies);
            }
        },
        on: {
            joined: (e, ctx) => {
                meet(ctx.view());
                desk.news.value = `${name(e.id)} sat down.`;
            },
            left: (e, ctx) => {
                if (began.includes(e.id) && !fallen.includes(e.id)) fallen.push(e.id);
                note(e, `${e.name} left.`);
                pay(ctx.me());
            },
            started: (e, ctx) => {
                meet(ctx.view());
                log = [];
                heckles = {};
                undertakers = {};
                fallen = [];
                early = [];
                began = ctx.view().players.map(p => p.id);
                round = e.round;
                desk.calls.value = { now: null, right: 0, all: 0 };
                desk.paper.value = null;
                note(e, `Round ${e.round}. ${name(e.first)} starts.`);
            },
            turn: (e, ctx) => {
                desk.moved.value = false;
                forget();
                note(e, onThis(e.id, ctx.view().total, ctx.me()) || undefined);
            },
            rolled: (e, ctx) => {
                desk.moved.value = true;
                desk.news.value = e.slept
                    ? `${asleep(e)}rolled.`
                    : onThis(e.id, e.before, ctx.me()) || `${name(e.id)} rolls.`;
            },
            settled: e => {
                const slept = asleep(e),
                    who = slept || `${name(e.id)} `;
                note(
                    e,
                    e.bust
                        ? `${who}rolled a ${e.die} at ${e.before}.`
                        : e.counted
                          ? `${who}rolled a ${e.die}.${slept ? "" : ` That makes ${e.total}.`}`
                          : `${who}rolled a 3. Free.`
                );
                for (const [id, dies] of said) {
                    const u = (undertakers[id] ??= { right: 0, all: 0 });
                    u.all++;
                    if (dies === e.bust) u.right++;
                }
                const c = desk.calls.value;
                if (c.now)
                    desk.calls.value = {
                        now: null,
                        all: c.all + 1,
                        right: c.right + Number((c.now === "dies") === e.bust)
                    };
                said.clear();
            },
            owed: e => {
                desk.moved.value = true;
                forget();
                note(
                    e,
                    e.slept ? `${asleep(e)}turned it down.` : `${name(e.id)} turns ${e.from} down.`
                );
            },
            chose: e =>
                note(
                    e,
                    e.slept
                        ? `${name(e.id)} was asleep. It goes to ${name(e.target)}.`
                        : `${name(e.id)} hands it to ${name(e.target)}.`
                ),
            died: (e, ctx) => {
                fallen.push(e.id);
                note(
                    e,
                    `${name(e.id)} is dead${e.livesLost > 1 ? `, with ${e.livesLost} lives left` : ""}.`
                );
                pay(ctx.me());
            },
            over: (e, ctx) => {
                note(e, `${name(e.winner)} is the last one standing.`);
                const me = ctx.me() ?? "",
                    bets = x.bets.value,
                    page = {
                        ...recap(
                            log,
                            people,
                            heckles,
                            undertakers,
                            ctx.view().players.find(p => p.id === e.winner)?.lives
                        ),
                        round: ctx.view().round,
                        bill: began.includes(me)
                            ? bill({
                                  me,
                                  players: began.length,
                                  fallen,
                                  early,
                                  stake: x.stake.value,
                                  bets,
                                  name
                              })
                            : null,
                        gossip: gossip(bets, me, name)
                    };
                void ctx.clock.wait(1200).then(() => {
                    // The next round is on, or we left.
                    if (ctx.view().phase === "playing" || !ctx.view().players.length) return;
                    desk.paper.value = page;
                });
            },
            reset: () => {
                desk.news.value = "New round. Who's in?";
            }
        }
    };
}
