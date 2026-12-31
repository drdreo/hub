/** Bets and chips. The lobby shows the slip too, where bets are made. */
import { useState, type CSSProperties } from "react";
import { Face, lookColour } from "../../../labs/drumherum/faces.tsx";
import { buzz } from "../../../labs/drumherum/shared.tsx";
import type { Bet, TableExtras } from "../../net/extras.ts";
import type { View } from "../../stage/act.ts";
import { LifeDie } from "./bits.tsx";
import { signed } from "./rules.ts";
import "./slip.css";

interface SlipProps {
    v: View;
    me: string;
    x: TableExtras;
    bets: Bet[];
    name(id: string): string;
    /** Already picked. */ against?: string | null;
}
/** Two players bet on themselves: whoever survives longer gets the money. Once the round runs you can only watch. */
export function Slip({ v, me, x, bets, name, against = null }: SlipProps) {
    const watch = v.phase !== "lobby" || !v.players.some(p => p.id === me);
    const [on, setOn] = useState<string | null>(against),
        [amount, setAmount] = useState(5);
    const live = (b: Bet) => b.status === "open" || b.status === "on",
        taken = (id: string) =>
            bets.some(b => live(b) && [b.from, b.to].includes(id) && [b.from, b.to].includes(me)),
        field = v.players.filter(p => p.lives && p.id !== me),
        asking = bets.find(b => b.from === me && b.status === "open"),
        who = field.find(p => p.id === on && !taken(p.id));
    // My own bets first, then everybody else's.
    const own = (b: Bet) => b.from === me || b.to === me,
        rows = [
            // Whoever waits for my answer comes before everything.
            ...bets.filter(b => own(b) && b.status === "open" && b.to === me),
            ...bets.filter(b => own(b) && !(b.status === "open" && b.to === me)).reverse(),
            ...bets.filter(b => !own(b) && b.status !== "open" && b.status !== "declined").reverse()
        ].slice(0, watch ? 4 : 2);
    const seat = (id: string) => v.players.find(p => p.id === id);
    return (
        <div className={`zs-slip ${watch ? "watch" : ""}`}>
            <h2>
                {watch ? "Who lives longer?" : "You or them?"}
                <small>{watch ? "made before the round" : "whoever lives longer gets it"}</small>
            </h2>
            {!watch && (
                <>
                    <div
                        className="field"
                        role="radiogroup"
                        aria-label="Bet against">
                        {field.map(p => (
                            <button
                                key={p.id}
                                role="radio"
                                aria-checked={who?.id === p.id}
                                aria-label={p.name}
                                disabled={taken(p.id)}
                                style={{ "--look": lookColour(p.look) } as CSSProperties}
                                onClick={() => setOn(p.id)}>
                                <Face
                                    look={p.look}
                                    bare
                                />
                            </button>
                        ))}
                    </div>
                    <div className="put">
                        {[1, 5, 10].map(n => (
                            <button
                                key={n}
                                aria-pressed={amount === n}
                                aria-label={`${n} chips`}
                                onClick={() => setAmount(n)}>
                                {n}
                            </button>
                        ))}
                        {asking ? (
                            <button
                                className="go"
                                onClick={() => x.cancel(asking.id)}>
                                Take it back
                            </button>
                        ) : (
                            <button
                                className="go"
                                disabled={!who}
                                onClick={() => {
                                    buzz(14);
                                    x.propose(who!.id, amount);
                                    setOn(null);
                                }}>
                                {who ? `Outlive ${who.name}` : "Pick a face"}
                            </button>
                        )}
                    </div>
                </>
            )}
            <ul>
                {rows.length ? (
                    rows.map(b => {
                        const out = b.status === "won" ? b.to : b.status === "lost" ? b.from : null,
                            side = (id: string) => (
                                <span className={out === id ? "out" : out ? "won" : ""}>
                                    <Face look={seat(id)?.look ?? 0} />
                                    {b.status === "on" && v.phase !== "lobby" && (
                                        <LifeDie lives={seat(id)?.lives ?? 0} />
                                    )}
                                    {id === me ? "You" : name(id)}
                                </span>
                            );
                        const how = {
                            open: "asked",
                            on: "running",
                            declined: "chickened out",
                            won: `${b.from === me ? "you" : name(b.from)} got it`,
                            lost: `${b.to === me ? "you" : name(b.to)} got it`,
                            void: "off"
                        }[b.status];
                        return (
                            <li
                                key={b.id}
                                className={`${b.status} ${b.status === "open" && b.to === me && !watch ? "me" : ""}`}>
                                {side(b.from)}
                                <b aria-label={`${b.amount} chips against`}>{b.amount}</b>
                                {side(b.to)}
                                {b.status === "open" && b.to === me && !watch ? (
                                    <span className="answer">
                                        <button onClick={() => x.answer(b.id, false)}>Na</button>
                                        <button
                                            className="yes"
                                            onClick={() => x.answer(b.id, true)}>
                                            Passt
                                        </button>
                                    </span>
                                ) : (
                                    // Two dice say it better than a word.
                                    (b.status !== "on" || v.phase === "lobby") && <small>{how}</small>
                                )}
                            </li>
                        );
                    })
                ) : (
                    <li className="none">
                        {watch
                            ? "No bets running. Cowards, all of them."
                            : "No bets yet. Chips only, pride extra."}
                    </li>
                )}
            </ul>
        </div>
    );
}

export function Tally({
    v,
    me,
    chips,
    stake
}: {
    v: View;
    me: string;
    chips: Record<string, number>;
    stake: number;
}) {
    const rows = [...v.players].sort(
        (a, b) => (chips[b.id] ?? 0) - (chips[a.id] ?? 0) || b.wins - a.wins
    );
    return (
        <div className="zs-tally">
            <h2>
                The table so far
                <small>
                    {v.round ? `round ${v.round}` : "nothing played yet"}, {stake} each
                </small>
            </h2>
            <ol className={rows.length > 4 ? "two" : ""}>
                {rows.map(p => (
                    <li
                        key={p.id}
                        className={p.id === me ? "me" : ""}>
                        <span>{p.name}</span>
                        <small>
                            {p.wins} {p.wins === 1 ? "win" : "wins"}
                        </small>
                        <b>{signed(chips[p.id] ?? 0)}</b>
                    </li>
                ))}
            </ol>
        </div>
    );
}
