import type { GameEvent } from "../../src/game/engine.ts";
import { pick } from "./shared.tsx";

export interface Who {
    id: string;
    name: string;
    look: number;
}
export interface Award {
    who: Who;
    title: string;
    line: string;
    /** Bigger is juicier. */ score: number;
}
export interface Obituary {
    who: Who;
    line: string;
}
export interface Recap {
    round: number;
    headline: string;
    deck: string;
    winner: Who;
    awards: Award[];
    dead: Obituary[];
}

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
const lives = (n: number) => (n === 1 ? "one life" : `${n} lives`);

/** Tomorrow's front page, worked out from nothing but the events of one round. */
export function recap(
    log: GameEvent[],
    people: Map<string, Who>,
    heckles: Record<string, number>,
    /** How often the dead were right about the next roll. */
    calls: Record<string, { right: number; all: number }> = {},
    /** The lives of the winner. The events alone miss what was paid while nobody looked. */ spared?: number
): Recap {
    const who = (id: string): Who => people.get(id) ?? { id, name: "Somebody", look: 0 };
    const award = (id: string, score: number, title: string, line: string) =>
        all.push({ who: who(id), score, title, line });
    const all: Award[] = [],
        dead: Obituary[] = [],
        owes: Record<string, number[]> = {},
        picks: Record<string, number> = {},
        bravest: Record<string, number> = {},
        left: Record<string, number> = {};
    let rolls = 0,
        winner = "",
        round = 0,
        last: Extract<GameEvent, { type: "rolled" }> | null = null;
    for (const [i, e] of log.entries()) {
        if (e.type === "started") round = e.round;
        if (e.type === "over") winner = e.winner;
        if (e.type === "rolled") {
            rolls++;
            last = e;
            const { id, die, before } = e;
            if (!e.bust && before >= 12) bravest[id] = Math.max(bravest[id] ?? 0, before);
            if (die === 3 && before === 15)
                award(id, 100, "Three at fifteen", "Five numbers kill. Rolled the sixth. Shrugged.");
            if (die === 6 && before === 15)
                award(id, 88, "Twenty-one", "A six on top of fifteen. Right number, wrong game.");
            if (die === 6 && before === 10)
                award(
                    id,
                    84,
                    "Never lucky",
                    "Ten on the dial. One number kills. Guess which one came."
                );
            if (die === 6 && before === 9) {
                const next = log.slice(i).find(x => x.type === "turn");
                award(
                    id,
                    56,
                    "Special delivery",
                    `A six at nine: exactly fifteen, wrapped up for ${
                        next?.type === "turn" ? who(next.id).name : "the neighbour"
                    }.`
                );
            }
        }
        if (e.type === "owed") {
            (owes[e.id] ??= []).push(e.from);
            left[e.id] = e.lives;
        }
        if (e.type === "chose") {
            const k = `${e.id}>${e.target}`;
            picks[k] = (picks[k] ?? 0) + 1;
        }
        if (e.type === "died") {
            const n = e.livesLost;
            dead.push({
                who: who(e.id),
                line: `Rolled ${last?.die ?? "?"} at ${last?.before ?? "?"}. ${
                    n === 1 ? "Had nothing left to lose." : `${n} lives, unused.`
                }`
            });
            if (n >= 4)
                award(
                    e.id,
                    50 + n * 6,
                    n === 6 ? "Died rich" : "Died comfortable",
                    `Took ${n === 6 ? "all six" : n} lives to the grave. None of them helped.`
                );
            if (dead.length === 1)
                award(
                    e.id,
                    30,
                    "Early to bed",
                    `Out after ${rolls} rolls. Somebody has to mind the coats.`
                );
        }
    }
    for (const [id, from] of Object.entries(owes)) {
        const low = Math.min(...from);
        award(
            id,
            36 + from.length * 9 + (15 - low) * 3,
            "Most cowardly",
            `Turned it down ${times(from.length)}${low <= 11 ? `, once at a mere ${low}` : ""}.`
        );
    }
    for (const [id, n] of Object.entries(bravest))
        award(
            id,
            40 + (n - 12) * 9,
            "Nerves of steel",
            `Rolled at ${n} and is still telling everybody about it.`
        );
    for (const [k, n] of Object.entries(picks)) {
        const [a, b] = k.split(">") as [string, string];
        if (n > 1) award(a, 44 + n * 8, "It's personal", `Handed it to ${who(b).name} ${times(n)}.`);
    }
    for (const [id, n] of Object.entries(heckles))
        if (n >= 4) award(id, 34 + n * 2, "Biggest gob", `${n} remarks, not one of them useful.`);

    const [best] = Object.entries(calls)
        .filter(([, c]) => c.all >= 3)
        .sort(([, a], [, b]) => b.right / b.all - a.right / a.all || b.all - a.all);
    if (best)
        award(
            best[0],
            62 + best[1].right,
            "Best undertaker",
            `Called ${best[1].right} of ${best[1].all} right, from below.`
        );

    // One story per person first, juiciest on top, then fill up.
    all.sort((a, b) => b.score - a.score);
    const awards: Award[] = [];
    for (const fresh of [true, false])
        for (const a of all)
            if (
                awards.length < 4 &&
                !awards.includes(a) &&
                !awards.some(x => x.title === a.title || (fresh && x.who.id === a.who.id))
            )
                awards.push(a);
    const w = who(winner),
        kept = spared ?? left[winner] ?? 6;
    return {
        round,
        winner: w,
        awards: awards.sort((a, b) => b.score - a.score),
        dead,
        headline:
            kept === 6
                ? `${w.name}: not a scratch`
                : kept === 1
                  ? `${w.name} by a whisker`
                  : pick(
                        [`${w.name} outlives them all`, `${w.name} just won't die`],
                        (rolls % 10) / 10
                    ),
        deck: `${rolls} rolls, ${dead.length} mourned, ${lives(
            kept
        )} to spare. Witnesses speak of "pure luck".`
    };
}
