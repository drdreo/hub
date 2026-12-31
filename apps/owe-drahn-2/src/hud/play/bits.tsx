/** Small printed things: dice, a cup, a beer that runs empty, a lock. All flat, all drawn with the same thick ink. */
import { useLayoutEffect, useState } from "react";
import { lives as say } from "./rules.ts";

const PIPS: [number, number][][] = [
    [],
    [[12, 12]],
    [
        [7, 17],
        [17, 7]
    ],
    [
        [6.5, 17.5],
        [12, 12],
        [17.5, 6.5]
    ],
    [
        [7, 7],
        [17, 7],
        [7, 17],
        [17, 17]
    ],
    [
        [6.5, 6.5],
        [17.5, 6.5],
        [12, 12],
        [6.5, 17.5],
        [17.5, 17.5]
    ],
    [
        [7, 6],
        [17, 6],
        [7, 12],
        [17, 12],
        [7, 18],
        [17, 18]
    ]
];
export const DieFace = ({ n, className = "" }: { n: number; className?: string }) => (
    <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className={`pl-pips ${className} n${n}`}>
        <rect
            x="1"
            y="1"
            width="22"
            height="22"
            rx="4.5"
        />
        {n ? (
            PIPS[n]?.map(([x, y]) => (
                <circle
                    key={`${x},${y}`}
                    cx={x}
                    cy={y}
                    r={n === 1 ? 3.6 : 2.5}
                />
            ))
        ) : (
            <path d="M7 7l10 10M17 7L7 17" />
        )}
    </svg>
);
/** The dice that kill now. */
export const Kills = ({ dice }: { dice: number[] }) => (
    <span className="pl-kills">
        {dice.map(n => (
            <DieFace
                key={n}
                n={n}
            />
        ))}
    </span>
);

/** Your lives are a die in front of you, the way it is played at a real table: owe drahn turns it down by one. */
export function LifeDie({ lives }: { lives: number }) {
    const [turn, setTurn] = useState({ from: lives, to: lives, key: 0 });
    useLayoutEffect(() => {
        setTurn(t =>
            t.to === lives ? t : { from: lives < t.to ? t.to : lives, to: lives, key: t.key + 1 }
        );
    }, [lives]);
    return (
        <i
            role="img"
            aria-label={say(lives)}
            className={`pl-die ${turn.from > turn.to ? "down" : ""}`}>
            <i key={turn.key}>
                <DieFace
                    n={turn.from}
                    className="front"
                />
                <DieFace
                    n={turn.to}
                    className="top"
                />
            </i>
        </i>
    );
}

export const Chip = () => (
    <svg
        viewBox="0 0 24 24"
        className="pl-chip"
        aria-hidden="true">
        <circle
            cx="12"
            cy="12"
            r="10"
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            strokeDasharray="5.2 5.27"
        />
        <circle
            cx="12"
            cy="12"
            r="7"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
        />
    </svg>
);
/** So many chips are riding on this one. */
export const BetChip = ({ n, title }: { n: number; title: string }) => (
    <span
        className="pl-bet"
        role="img"
        aria-label={title}>
        {n}
    </span>
);
/** The leather cup, tipped over: this one has it. */
export const CupMark = () => (
    <svg
        viewBox="0 0 40 40"
        className="pl-cup"
        aria-hidden="true">
        <g
            transform="rotate(-24 20 20)"
            strokeWidth="3.4"
            strokeLinejoin="round"
            strokeLinecap="round">
            <path d="M8 11h24l-4 22q-8 4-16 0z" />
            <ellipse
                cx="20"
                cy="11"
                rx="12"
                ry="4.4"
                className="in"
            />
            <path
                d="M10 20q10 4 20 0"
                fill="none"
            />
        </g>
    </svg>
);
export const LockMark = () => (
    <svg
        viewBox="0 0 24 24"
        className="pl-lock"
        aria-hidden="true">
        <path
            d="M7 11V8a5 5 0 0 1 10 0v3"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
        />
        <rect
            x="4"
            y="11"
            width="16"
            height="11"
            rx="1.5"
            fill="currentColor"
        />
    </svg>
);
export const BotMark = () => (
    <svg
        viewBox="0 0 24 24"
        className="pl-bot"
        role="img"
        aria-label="a bot">
        <path
            d="M12 8V3.5M8 3h8"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
        />
        <rect
            x="3"
            y="8"
            width="18"
            height="14"
            rx="2.5"
            fill="#fbf3df"
            stroke="currentColor"
            strokeWidth="2.6"
        />
        <path
            d="M8.5 12.5v.6M15.5 12.5v.6M8 17.8h8"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
        />
    </svg>
);
/** The clock of the table: a beer that runs empty. `left` is 1 when full. */
export function Beer({ left, seconds }: { left: number; seconds: number }) {
    const top = 32 - 21 * Math.min(1, Math.max(0, left));
    return (
        <svg
            viewBox="0 0 36 38"
            className={`pl-beer ${seconds <= 5 ? "last" : ""}`}
            role="img"
            aria-label={`${seconds} seconds left`}>
            <path
                d="M4 6h21v26q0 3-3 3H7q-3 0-3-3zM25 14h4q4 0 4 4v6q0 4-4 4h-4"
                className="halo"
            />
            <path
                d="M4 6h21v26q0 3-3 3H7q-3 0-3-3z"
                className="glass"
            />
            <rect
                x="6"
                width="17"
                y={top}
                height={33 - top}
                className="beer"
            />
            {left > 0.03 && (
                <path
                    d={`M6 ${top + 1}v-3q2-3 5-1.4 3-2.8 6 0 3-1.4 6 1.4v3z`}
                    className="foam"
                />
            )}
            <path
                d="M4 6h21v26q0 3-3 3H7q-3 0-3-3z"
                className="rim"
                fill="none"
            />
            <path
                d="M25 14h4q4 0 4 4v6q0 4-4 4h-4"
                className="rim"
                fill="none"
            />
        </svg>
    );
}
