/** The whole game in three small prints, for whoever got the link and never heard of it. */
import type { ReactNode } from "react";

const PIPS: Record<number, [number, number][]> = {
    4: [
        [-7, -7],
        [7, -7],
        [-7, 7],
        [7, 7]
    ],
    5: [
        [-7, -7],
        [7, -7],
        [0, 0],
        [-7, 7],
        [7, 7]
    ]
};
interface DieProps {
    n: number;
    at: [number, number];
    turn?: number;
    size?: number;
}
const Die = ({ n, at, turn = 0, size = 1 }: DieProps) => (
    <g transform={`translate(${at[0]} ${at[1]}) rotate(${turn}) scale(${size})`}>
        <rect
            x="-15"
            y="-15"
            width="30"
            height="30"
            rx="6"
            className="paper"
        />
        {PIPS[n]!.map(([x, y]) => (
            <circle
                key={`${x} ${y}`}
                cx={x}
                cy={y}
                r="3.4"
                className="dot"
            />
        ))}
    </g>
);

function Print({ children, says }: { children: ReactNode; says: ReactNode }) {
    return (
        <li>
            <svg
                viewBox="0 0 100 70"
                aria-hidden="true">
                {children}
            </svg>
            <p>{says}</p>
        </li>
    );
}

export const Rules = () => (
    <ol
        className="zu-rules"
        aria-label="How it goes">
        <Print says="The die adds up">
            <text
                x="13"
                y="51">
                7
            </text>
            <Die
                n={4}
                at={[45, 39]}
                turn={-12}
            />
            <path
                d="M30 17c4-6 10-8 16-7M55 11c4 2 6 4 8 8"
                className="line"
            />
            <text
                x="82"
                y="51">
                11
            </text>
        </Print>
        <Print says="Over 15 is dead">
            <path
                d="M8 64c12-4 72-5 84-1"
                className="line"
            />
            <path
                d="M29 62V32c0-26 42-26 42 0v30z"
                className="stone"
            />
            <text
                x="50"
                y="54"
                className="cut">
                16
            </text>
            <path
                d="M50 13v15M43.500 19h13"
                className="cross"
            />
            <path
                d="M18 62c-1-6-4-9-7-10M18 62c0-7 2-11 5-13M82 61c0-6-2-9-5-11M82 61c1-5 4-8 7-9"
                className="line"
            />
        </Print>
        <Print says="From 10: pay a life, back to 0">
            <text
                x="24"
                y="35">
                13
            </text>
            <path
                d="M5 31 43 17"
                className="strike"
            />
            <path
                d="M49 24h14M58 18l6 6-6 6"
                className="line"
            />
            <text
                x="82"
                y="35">
                0
            </text>
            <Die
                n={5}
                at={[28, 56]}
                turn={-6}
                size={0.8}
            />
            <path
                d="M46 56h9M51 51l5 5-5 5"
                className="line"
            />
            <Die
                n={4}
                at={[74, 56]}
                turn={7}
                size={0.8}
            />
        </Print>
    </ol>
);
