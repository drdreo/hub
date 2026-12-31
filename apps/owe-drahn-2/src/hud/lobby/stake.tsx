import { STAKES } from "../../net/extras.ts";
import { Sheet } from "./sheet.tsx";

const WORDS = [
    "for the honour",
    "timid",
    "careful",
    "a decent round",
    "somebody's confident",
    "somebody's drunk",
    "somebody's lying"
];

function Pile({ n }: { n: number }) {
    const tint = ["red", "paper", "page"];
    return (
        <svg
            viewBox="0 0 90 46"
            aria-hidden="true"
            className="zu-pile">
            {n === 0 && (
                <path
                    d="M14 38h62"
                    strokeDasharray="1 8"
                />
            )}
            {Array.from({ length: n * 2 }, (_, i) => {
                const pile = i % 3,
                    h = Math.floor(i / 3);
                return (
                    <g
                        key={i}
                        transform={`translate(${17 + pile * 28 + (h % 2)} ${37 - h * 7})`}>
                        <path d="M-13-4v5a13 5 0 0 0 26 0v-5" />
                        <ellipse
                            cy="-4"
                            rx="13"
                            ry="5"
                            className={tint[(pile + h) % 3]}
                        />
                    </g>
                );
            })}
        </svg>
    );
}

interface StakeProps {
    stake: number;
    set(n: number): void;
    onClose(): void;
}
export function StakeSheet({ stake, set, onClose }: StakeProps) {
    const level = STAKES.indexOf(stake),
        to = (n: number) => () => set(STAKES[Math.min(STAKES.length - 1, Math.max(0, level + n))]!);
    return (
        <Sheet
            label="Stake per player in chips"
            kind="stake"
            onClose={onClose}>
            <h2>Everybody puts in</h2>
            <div className="scale">
                <button
                    aria-label="Lower the stake"
                    disabled={level <= 0}
                    onClick={to(-1)}>
                    −
                </button>
                <p aria-live="polite">
                    <Pile n={level} />
                    <b>{stake}</b> <span>{stake === 1 ? "chip" : "chips"} each</span>
                    <i>{WORDS[level]}</i>
                </p>
                <button
                    aria-label="Raise the stake"
                    disabled={level >= STAKES.length - 1}
                    onClick={to(1)}>
                    +
                </button>
            </div>
            <p className="note">The last one alive takes it all. Everybody has to say Passt again.</p>
            <button
                className="strong"
                onClick={onClose}>
                Done
            </button>
        </Sheet>
    );
}
