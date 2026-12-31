import type { CSSProperties } from "react";
import { Face, lookColour } from "../../../labs/drumherum/faces.tsx";
import type { Player } from "../../game/engine.ts";

const TILT = [-5, 3, -2, 6, 4, -4, 2, -6, 5, -3];

interface MatProps {
    p: Player;
    i: number;
    mine: boolean;
    /** Made up, and it shows. */ bot: boolean;
    chips?: number;
    /** Bets that are on. */ stakes: { id: string; mark: number; amount: number; name: string }[];
    onFlip(): void;
    onBet(): void;
    onKick(): void;
}
/** A seat is a beer mat. Face up: still talking. Flipped: ready. A bot is always ready, so it keeps its face. */
export function Mat({ p, i, mine, bot, chips, stakes, onFlip, onBet, onKick }: MatProps) {
    const style = {
        "--look": lookColour(p.look),
        "--tilt": `${TILT[i % TILT.length]}deg`
    } as CSSProperties;
    const label = `${p.name}${mine ? " (you)" : bot ? ", a bot" : ""}, ${
        p.connected ? "" : "lost the connection, "
    }${p.ready ? "ready" : "not ready"}${stakes.map(s => `, ${s.amount} against ${s.name}`).join("")}`;
    return (
        <div
            className={`zu-seat ${p.connected ? "" : "away"} ${mine ? "mine" : ""}`}
            style={style}>
            <button
                className="zu-flip"
                aria-label={`${label}. ${mine ? "Flip your mat" : `Bet against ${p.name}`}.`}
                onClick={mine ? onFlip : onBet}>
                <span className={`zu-mat ${p.ready && !bot ? "flipped" : ""}`}>
                    <span className="zu-face">
                        <Face
                            look={p.look}
                            bare
                        />
                    </span>
                    <span className="zu-passt">
                        <svg
                            viewBox="0 0 40 40"
                            aria-hidden="true">
                            <path
                                d="M7 21c4 3 7 6 9 10C20 22 26 15 34 9"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="6"
                                strokeLinecap="round"
                            />
                        </svg>
                        passt!
                    </span>
                </span>
                {!!stakes.length && (
                    <span
                        className="zu-stakes"
                        aria-hidden="true">
                        {stakes.slice(0, 3).map(s => (
                            <i
                                key={s.id}
                                className={`c${s.mark}`}>
                                {s.amount}
                            </i>
                        ))}
                    </span>
                )}
                {bot && (
                    <span
                        className="zu-bot"
                        aria-hidden="true">
                        bot
                    </span>
                )}
            </button>
            {bot && (
                <button
                    className="zu-kick"
                    aria-label={`Send ${p.name} home`}
                    onClick={onKick}>
                    <svg
                        viewBox="0 0 24 24"
                        aria-hidden="true">
                        <path d="M7.500 7.500l9 9M16.500 7.500l-9 9" />
                    </svg>
                </button>
            )}
            <span
                className="zu-who"
                aria-hidden="true">
                <span>{p.name}</span>
                {chips !== undefined && (
                    <em>
                        {chips > 0 ? "+" : chips < 0 ? "−" : ""}
                        {Math.abs(chips)}
                    </em>
                )}
            </span>
        </div>
    );
}
