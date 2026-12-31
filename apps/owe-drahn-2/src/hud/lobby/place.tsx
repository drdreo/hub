import type { CSSProperties } from "react";
import { PLACES, placeOf, TOUR } from "../../places/index.ts";
import type { PlaceInfo } from "../../places/place.ts";
import { Sheet } from "./sheet.tsx";

const inks = (p: PlaceInfo) =>
    ({
        "--page": p.colours.page,
        "--pale": p.colours.pale,
        "--ink": p.colours.ink,
        "--red": p.colours.hot
    }) as CSSProperties;

/** The printed picture. A place that has none yet gets a painted board. */
function Sign({ p }: { p: PlaceInfo }) {
    if (p.sign)
        return (
            <span
                className="zu-sign"
                aria-hidden="true"
                // Our own drawings, from src/places.
                dangerouslySetInnerHTML={{ __html: p.sign }}
            />
        );
    return (
        <span
            className="zu-sign"
            aria-hidden="true">
            <svg viewBox="0 0 100 100">
                <path
                    d="M30 4v26M70 4v24"
                    className="line"
                />
                <path
                    d="M7 31 92 27l2 42-86 5z"
                    className="paper"
                />
                <path
                    d="M15 39h.01M85 35h.01M16 66h.01M86 61h.01"
                    className="nail"
                />
                <text
                    x="50"
                    y="59"
                    transform="rotate(-3 50 50)"
                    textLength={Math.min(66, p.name.length * 13)}
                    lengthAdjust="spacingAndGlyphs">
                    {p.name}
                </text>
            </svg>
        </span>
    );
}

interface PlaceProps {
    /** What was picked, see placeOf. */ choice: string;
    /** The table's code. */ table: string;
    /** The one that is played there, see roundOf. */ round: number;
}
/** Where we play, hanging over the table. */
export function PlaceSign({ choice, table, round, onOpen }: PlaceProps & { onOpen(): void }) {
    const p = placeOf(choice, table, round);
    return (
        <button
            className="zu-place"
            aria-label={`We play at: ${p.name}. Go somewhere else.`}
            onClick={onOpen}>
            <span
                key={p.id}
                className="board">
                <Sign p={p} />
                <span className="text">
                    {choice === TOUR && <small>Beisltour, stop {round}</small>}
                    <b>{p.name}</b>
                    <i>{p.line}</i>
                </span>
            </span>
            <span
                className="else"
                aria-hidden="true">
                elsewhere?
            </span>
        </button>
    );
}

/** Every place on a ticket in its own colours, so picking one is picking a tablecloth. */
export function PlaceSheet({
    choice,
    table,
    round,
    onPick,
    onClose
}: PlaceProps & { onPick(id: string): void; onClose(): void }) {
    const pick = (id: string) => () => {
        onPick(id);
        onClose();
    };
    return (
        <Sheet
            label="Where do we play?"
            kind="places"
            onClose={onClose}>
            <h2>Where do we play?</h2>
            <ul>
                {PLACES.map(p => (
                    <li key={p.id}>
                        <button
                            className="ticket"
                            aria-pressed={choice === p.id}
                            style={inks(p)}
                            onClick={pick(p.id)}>
                            <Sign p={p} />
                            <span className="text">
                                <b>{p.name}</b>
                                <i>{p.line}</i>
                            </span>
                        </button>
                    </li>
                ))}
                <li className="half">
                    <button
                        aria-pressed={choice === TOUR}
                        onClick={pick(TOUR)}>
                        <b>Beisltour</b>
                        <i>A new place every round</i>
                    </button>
                </li>
                <li className="half">
                    <button
                        aria-pressed={choice === ""}
                        onClick={pick("")}>
                        <b>Let the name decide</b>
                        <i>It says: {placeOf("", table, round).name}</i>
                    </button>
                </li>
            </ul>
        </Sheet>
    );
}
