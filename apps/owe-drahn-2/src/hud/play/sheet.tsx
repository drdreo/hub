/** What comes up over the table when it is asked for, and who has to go next. */
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Face } from "../../../labs/drumherum/faces.tsx";
import { SAY, THINGS, type Thing } from "../../../labs/drumherum/flings.ts";
import type { Player } from "../../game/engine.ts";
import type { Bet, TableExtras } from "../../net/extras.ts";
import type { View } from "../../stage/act.ts";
import { BotMark, LifeDie } from "./bits.tsx";
import { look } from "./people.tsx";
import { Slip, Tally } from "./slip.tsx";

export type Tab = "say" | "bet" | "tally";
export type Heckle = (kind: "say" | "toss", k: string) => void;

interface MoreProps {
    v: View;
    me: string;
    x: TableExtras;
    bets: Bet[];
    chips: Record<string, number>;
    stake: number;
    tab: Tab;
    setTab(t: Tab): void;
    /** Who gets it. */ target: Player | undefined;
    hoarse: boolean;
    onHeckle: Heckle;
    onClose(): void;
}
/** Heckles, bets and chips. It leaves by itself as soon as it has been used, or when it is your turn. */
export function More({ v, me, x, bets, chips, stake, tab, setTab, ...o }: MoreProps) {
    const I = v.players.find(p => p.id === me),
        dead = v.phase === "playing" && !I?.lives,
        words = dead
            ? ["kumm", "trau", "nix", "geh", "oida", "baba"]
            : ["trau", "owe", "geh", "nix", "oida", "baba"];
    return (
        <div
            className="pl-sheet pl-more"
            role="dialog"
            aria-label="Heckle, bets and chips"
            onKeyDown={e => e.key === "Escape" && o.onClose()}>
            <div
                className="pl-tabs"
                role="tablist">
                {(
                    [
                        ["say", "Heckle"],
                        ["bet", v.phase === "lobby" ? "Bet" : "Bets"],
                        ["tally", "Chips"]
                    ] as const
                ).map(([id, text]) => (
                    <button
                        key={id}
                        role="tab"
                        id={`pl-tab-${id}`}
                        aria-controls="pl-body"
                        aria-selected={tab === id}
                        onClick={() => setTab(id)}>
                        {text}
                    </button>
                ))}
            </div>
            <div
                className="pl-body"
                id="pl-body"
                role="tabpanel"
                aria-labelledby={`pl-tab-${tab}`}>
                {tab === "bet" ? (
                    <Slip
                        {...{ v, me, x, bets }}
                        name={id => v.players.find(p => p.id === id)?.name ?? "somebody"}
                    />
                ) : tab === "tally" ? (
                    <Tally {...{ v, me, chips, stake }} />
                ) : I ? (
                    <div className={`pl-say ${o.hoarse ? "hoarse" : ""}`}>
                        <h2>
                            At {o.target?.name ?? "nobody"}
                            <small>tap a name to aim</small>
                        </h2>
                        {(Object.keys(THINGS) as Thing[]).map(k => (
                            <button
                                key={k}
                                className="thing"
                                aria-label={`Throw a ${THINGS[k].name}`}
                                onClick={() => o.onHeckle("toss", k)}
                                dangerouslySetInnerHTML={{ __html: THINGS[k].air }}
                            />
                        ))}
                        {words.map(k => (
                            <button
                                key={k}
                                onClick={() => o.onHeckle("say", k)}>
                                <b>{SAY[k]![0]}</b>
                                <small>{SAY[k]![1]}</small>
                            </button>
                        ))}
                    </div>
                ) : (
                    <p className="pl-mute">
                        Only people at the table may shout. You get a seat next round.
                    </p>
                )}
            </div>
        </div>
    );
}

interface VictimsProps {
    all: Player[];
    /** Show which key picks whom. */ keys: boolean;
    /** Tells whether it was sent: too soon after the turn changed, a tap does not count. */
    onPick(id: string): boolean;
}
/** The meanest moment of the game, so it gets the whole table. */
export function Victims({ all, keys, onPick }: VictimsProps) {
    const [sent, setSent] = useState<string | null>(null),
        list = useRef<HTMLDivElement>(null);
    // When not everybody fits, the last row is cut in half on purpose: it says that there is more below.
    useLayoutEffect(() => {
        const el = list.current!;
        el.style.removeProperty("--row");
        if (el.scrollHeight <= el.clientHeight + 1) return;
        const fit = Math.floor(el.clientHeight / 62 - 0.5) + 0.5;
        el.style.setProperty("--row", `${el.clientHeight / fit - 6}px`);
    }, [all.length]);
    return (
        <div
            className={`pl-sheet pl-victims ${all.length < 5 ? "few" : ""}`}
            role="group"
            aria-label="Who goes next?">
            <h2>
                Who goes next?
                {all.length > 1 && <small>fewest lives first</small>}
            </h2>
            <div
                className="list"
                ref={list}>
                {all.map((p, i) => (
                    <button
                        key={p.id}
                        data-act="choose"
                        data-id={p.id}
                        aria-pressed={sent === p.id}
                        style={
                            {
                                ...look(p.look),
                                "--long": Math.max(...p.name.split(/[ -]/).map(w => w.length))
                            } as CSSProperties
                        }
                        onClick={() => {
                            if (onPick(p.id)) setSent(p.id);
                        }}>
                        <span className="f">
                            <Face
                                look={p.look}
                                bare
                            />
                            {p.bot && <BotMark />}
                        </span>
                        <span className="n">{p.name}</span>
                        {keys && i < 9 && <kbd aria-hidden="true">{i + 1}</kbd>}
                        <LifeDie lives={p.lives} />
                    </button>
                ))}
            </div>
        </div>
    );
}
