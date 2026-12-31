import { useEffect, useState } from "react";
import { useCell } from "../../cell.ts";
import { loudness, strike, STRIKES, wake, type Loudness } from "../../stage/audio.ts";

const NEXT: Record<Loudness, Loudness> = { all: "dice", dice: "off", off: "all" };
const WORD: Record<Loudness, string> = { all: "Everything", dice: "Only the dice", off: "Quiet" };

/** One button, three states. It says in a word what it just did. */
export function SoundSwitch({ className = "" }: { className?: string }) {
    const now = useCell(loudness),
        [said, setSaid] = useState(false);
    useEffect(() => {
        if (!said) return;
        const t = setTimeout(() => setSaid(false), 1800);
        return () => clearTimeout(t);
    }, [said, now]);
    return (
        <button
            className={`od-sound ${className}`}
            aria-label={`Sound: ${WORD[now]}`}
            onClick={() => {
                loudness.value = NEXT[now];
                setSaid(true);
                wake();
                // A sample, once the volume is up.
                if (loudness.value !== "off") setTimeout(() => strike(STRIKES.wood, 0.8), 120);
            }}>
            <svg
                viewBox="0 0 32 32"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinejoin="round"
                strokeLinecap="round"
                aria-hidden="true">
                {now === "dice" ? (
                    <>
                        <path d="M9.500 8.500 22 6l2.500 12.500L12 21z" />
                        <path
                            d="M13.500 11.600h.01M20.500 15.400h.01M17 13.500h.01"
                            strokeWidth="3.6"
                        />
                        <path d="M5 15.500c0 3 .6 5.500 2 8M27.500 6.500c1.300 2.300 2 4.600 2 7M8 28h16" />
                    </>
                ) : (
                    <>
                        <path
                            d="M4 12.500h5l7-6v19l-7-6H4z"
                            fill="currentColor"
                        />
                        {now === "all" ? (
                            <path d="M20.500 12c1.800 2.500 1.800 5.500 0 8M24.500 8.500c3.400 4.600 3.400 10.400 0 15" />
                        ) : (
                            <path d="M21 12.500l7 7M28 12.500l-7 7" />
                        )}
                    </>
                )}
            </svg>
            {said && <span role="status">{WORD[now]}</span>}
        </button>
    );
}
