/** Who is at the table: the tag over a seat, the strip for a crowd on a phone, the list on a computer. */
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { Face, lookColour } from "../../../labs/drumherum/faces.tsx";
import type { Player } from "../../game/engine.ts";
import type { Bet } from "../../net/extras.ts";
import type { View } from "../../stage/act.ts";
import { BetChip, Beer, BotMark, Chip, CupMark, LifeDie } from "./bits.tsx";
import type { Desk } from "./desk.ts";
import { betWith, lives, queue, signed } from "./rules.ts";

export const look = (n: number) => ({ "--look": lookColour(n) }) as CSSProperties;

/** What everybody needs to know about whose turn it is. */
export interface Turn {
    /** 0..1 and seconds, in the last stretch only. */ clock: { left: number; seconds: number } | null;
    /** They have been silent for a while, so their name can be knocked on. */ sleepy: boolean;
}
interface Shown {
    v: View;
    me: string;
    turn: Turn;
    bets: Bet[];
    onTap(p: Player): void;
}
/** My bet with them, on them. */
function Mine({ bets, me, p }: { bets: Bet[]; me: string; p: Player }) {
    const b = betWith(bets, me, p.id);
    return b ? (
        <BetChip
            n={b.amount}
            title={`${b.amount} chips that you outlive them`}
        />
    ) : null;
}
const label = (p: Player, v: View, me: string, turn: Turn) => {
    const now = v.turn === p.id;
    return `${p.id === me ? `You, ${p.name}` : p.name}, ${lives(p.lives)}${p.bot ? ", a bot" : ""}${
        p.connected || p.bot ? "" : ", lost the connection"
    }${now ? ", rolling now" : ""}. ${
        now && turn.sleepy ? "Knock on the table." : p.id === me ? "" : "Heckle them."
    }`.trim();
};
const state = (p: Player, v: View) =>
    `${v.turn === p.id ? "turn" : ""} ${p.lives ? "" : "dead"} ${p.connected ? "" : "away"}`;

export function Tag({ p, v, me, turn, bets, onTap, desk }: Shown & { p: Player; desk: Desk }) {
    const now = v.turn === p.id;
    return (
        <button
            ref={el => {
                if (el) desk.tags.set(p.id, el);
                else desk.tags.delete(p.id);
            }}
            className={`pl-tag ${state(p, v)}`}
            style={
                {
                    ...look(p.look),
                    "--tilt": `${((p.look * 37) % 5) - 2}`,
                    // A long word gets smaller type before it gets dots.
                    "--long": Math.max(...p.name.split(" ").map(w => w.length))
                } as CSSProperties
            }
            aria-label={label(p, v, me, turn)}
            onClick={() => onTap(p)}>
            <span className="plate">
                {now && <CupMark />}
                <span className="n">
                    {p.name}{" "}
                    <span className="s">
                        {p.bot && <BotMark />}
                        {p.lives > 0 && <LifeDie lives={p.lives} />}
                        <Mine {...{ bets, me, p }} />
                    </span>
                </span>
                {now && turn.sleepy && <b className="knock">knock!</b>}
                {now && turn.clock && <Beer {...turn.clock} />}
            </span>
        </button>
    );
}

/** Everybody moves up when the turn does, instead of jumping. */
function useMoveUp(order: string) {
    const box = useRef<HTMLDivElement>(null),
        was = useRef(new Map<string, number>());
    useLayoutEffect(() => {
        const el = box.current!,
            still = matchMedia("(prefers-reduced-motion: reduce)").matches,
            down = getComputedStyle(el).flexDirection === "column",
            now = new Map<string, number>();
        for (const c of el.children as HTMLCollectionOf<HTMLElement>) {
            const id = c.dataset["id"]!,
                at = down ? c.offsetTop : c.offsetLeft,
                from = was.current.get(id);
            now.set(id, at);
            if (still || from === undefined || from === at) continue;
            c.animate(
                [{ transform: `translate${down ? "Y" : "X"}(${from - at}px)` }, { transform: "none" }],
                { duration: 320, easing: "cubic-bezier(.3,.9,.3,1)" }
            );
        }
        was.current = now;
        el.scrollTo({ left: 0, top: 0 });
    }, [order]);
    return box;
}
/** More people than names fit on the table of a phone. Whoever rolls stands first, then it goes on in turn order. */
export function Strip({ v, me, turn, bets, onTap }: Shown) {
    const all = queue(v),
        box = useMoveUp(all.map(p => p.id).join());
    return (
        <div
            className="pl-strip"
            ref={box}
            role="group"
            aria-label="Everybody, in turn order">
            {all.map(p => (
                <button
                    key={p.id}
                    data-id={p.id}
                    className={state(p, v)}
                    style={look(p.look)}
                    aria-label={label(p, v, me, turn)}
                    onClick={() => onTap(p)}>
                    <span className="f">
                        <Face
                            look={p.look}
                            dead={!p.lives}
                            bare
                        />
                        {p.lives > 0 && <LifeDie lives={p.lives} />}
                        {p.bot && <BotMark />}
                        <Mine {...{ bets, me, p }} />
                        {v.turn === p.id && turn.clock && <Beer {...turn.clock} />}
                    </span>
                    <span className="n">
                        {v.turn === p.id && turn.sleepy ? "knock!" : p.id === me ? "You" : p.name}
                    </span>
                </button>
            ))}
        </div>
    );
}

/** On a computer there is room for the whole truth. */
export function Roster({ v, me, turn, onTap, chips, bets }: Shown & { chips: Record<string, number> }) {
    const rest = bets.filter(b => b.status === "on" && b.from !== me && b.to !== me),
        name = (id: string) => v.players.find(p => p.id === id)?.name ?? "somebody";
    return (
        <aside
            className={`pl-roster ${v.players.length > 9 ? "many" : ""}`}
            aria-label="Everybody, in turn order">
            <ol>
                {queue(v).map(p => {
                    const bet = betWith(bets, me, p.id);
                    return (
                        <li key={p.id}>
                            <button
                                className={state(p, v)}
                                style={look(p.look)}
                                disabled={p.id === me}
                                aria-label={`${label(p, v, me, turn)} ${signed(chips[p.id] ?? 0)} chips.`}
                                onClick={() => onTap(p)}>
                                <span className="f">
                                    <Face
                                        look={p.look}
                                        dead={!p.lives}
                                        bare
                                    />
                                </span>
                                <span className="n">
                                    {p.name}
                                    {p.bot && <BotMark />}
                                    <small>
                                        {v.turn === p.id && turn.sleepy ? (
                                            "asleep? Knock!"
                                        ) : (
                                            <>
                                                <Chip />
                                                {signed(chips[p.id] ?? 0)}
                                                {bet ? `, ${bet.amount} against you` : ""}
                                                {p.id === me ? ", that's you" : ""}
                                                {p.connected ? "" : ", lost the line"}
                                            </>
                                        )}
                                    </small>
                                </span>
                                {v.turn === p.id && turn.clock ? (
                                    <Beer {...turn.clock} />
                                ) : (
                                    v.turn === p.id && <CupMark />
                                )}
                                {p.lives > 0 && <LifeDie lives={p.lives} />}
                            </button>
                        </li>
                    );
                })}
            </ol>
            {rest.length > 0 && (
                <p>
                    <b>Bets running</b>
                    {rest.slice(0, 5).map(b => (
                        <span key={b.id}>
                            {name(b.from)} vs {name(b.to)}: {b.amount}
                        </span>
                    ))}
                </p>
            )}
        </aside>
    );
}
