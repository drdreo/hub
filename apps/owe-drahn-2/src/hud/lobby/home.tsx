import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Face, FACE_NAMES, lookColour } from "../../../labs/drumherum/faces.tsx";
import { buzz } from "../../../labs/drumherum/shared.tsx";
import { complete, nearest, newWord, readWord, slug } from "../../../labs/drumherum/words.ts";
import type { Peek } from "../../net/protocol.ts";
import { watchTable, type Seen } from "../../net/watch.ts";
import { Arrow } from "./arrow.tsx";
import { Fitted } from "./fitted.tsx";
import { NAMES, whoIsThere } from "./lines.ts";
import { Rules } from "./rules.tsx";

export interface HomeProps {
    /** What they typed. Empty: they take the one we made up. */ name: string;
    madeUp: string;
    setMadeUp(s: string): void;
    setName(s: string): void;
    look: number;
    setLook(n: number): void;
    sit(word: string): void;
    /** The table a link leads to. */ invited: string | null;
    by: { name: string; look: number } | null;
    /** A link that leads nowhere, as it was written. */ typo: string;
    /** Back to the front door, or at the door of a table. */ goTo(word: string | null): void;
    /** There is a server to ask who is there. */ online: boolean;
}

export function Home(p: HomeProps) {
    const { invited, online } = p,
        [seen, setSeen] = useState<Seen | null | undefined>(online ? undefined : { count: 2 }),
        [typed, setTyped] = useState(false);
    useEffect(() => {
        if (!invited || !online) return;
        setSeen(undefined);
        return watchTable(slug(invited), setSeen);
    }, [invited, online]);
    // Two people called Ferdl at one table would be one too many.
    const { madeUp, setMadeUp } = p;
    useEffect(() => {
        const taken = seen?.peek?.players.map(p => p.name) ?? [];
        if (taken.includes(madeUp)) setMadeUp(NAMES.find(n => !taken.includes(n)) ?? madeUp);
    }, [seen, madeUp, setMadeUp]);
    const nobody = !!invited && seen?.count === 0 && !seen.away,
        late = !nobody && seen?.peek?.phase === "playing",
        rule = <p className="zu-rule">One die. One count. Fifteen is fine, sixteen is your funeral.</p>;
    return (
        <main className={`zu-home ${invited ? "invited" : ""}`}>
            <header>
                <Title />
                {invited ? (
                    <div className="zu-invite">
                        {nobody ? (
                            <p>Nobody's at</p>
                        ) : p.by ? (
                            <p className="by">
                                {/* Once we see everybody, the face is among them. */}
                                {!seen?.peek && (
                                    <span style={{ "--look": lookColour(p.by.look) } as CSSProperties}>
                                        <Face
                                            look={p.by.look}
                                            bare
                                        />
                                    </span>
                                )}
                                <span>
                                    <b>{p.by.name}</b> wants you at
                                </span>
                            </p>
                        ) : (
                            <p>They want you at</p>
                        )}
                        <Fitted as="h2">{invited}</Fitted>
                        <p
                            className="zu-there"
                            role="status">
                            {!nobody && seen?.peek && <Faces of={seen.peek.players} />}
                            <span>
                                {!nobody
                                    ? whoIsThere(seen)
                                    : typed
                                      ? "yet. Somebody has to be first."
                                      : "any more. Open it again?"}
                            </span>
                        </p>
                    </div>
                ) : (
                    rule
                )}
            </header>
            {invited && (
                <div className="zu-how">
                    <Rules />
                    {rule}
                </div>
            )}
            <Me {...p} />
            {invited ? (
                <section className="zu-go">
                    <button
                        className="zu-cta"
                        onClick={() => p.sit(invited)}>
                        {nobody
                            ? typed
                                ? "Open it"
                                : "Open it again"
                            : late
                              ? "Come in and watch"
                              : "Sit down"}
                    </button>
                    {nobody ? (
                        <button
                            className="zu-plain"
                            onClick={() => p.goTo(null)}>
                            Go to another table
                        </button>
                    ) : (
                        <p className="zu-small">No account, no download, no money.</p>
                    )}
                </section>
            ) : (
                <section className="zu-go">
                    <button
                        className="zu-cta"
                        onClick={() => p.sit(newWord())}>
                        Make a table
                    </button>
                    <Join
                        typo={p.typo}
                        online={online}
                        sit={p.sit}
                        ask={w => {
                            setTyped(true);
                            p.goTo(w);
                        }}
                    />
                </section>
            )}
        </main>
    );
}

/** Who is there, people before bots. */
function Faces({ of }: { of: Peek["players"] }) {
    const here = of.filter(p => p.connected).sort((a, b) => Number(a.bot) - Number(b.bot));
    return (
        <span
            className="zu-faces"
            aria-hidden="true">
            {here.slice(0, 4).map(p => (
                <span
                    key={p.look}
                    style={{ "--look": lookColour(p.look) } as CSSProperties}>
                    <Face
                        look={p.look}
                        bare
                    />
                </span>
            ))}
        </span>
    );
}

function Title() {
    return (
        <h1
            className="zu-title"
            aria-label="Owe Drahn">
            {["Owe", "Drahn"].map((w, i) => (
                <span
                    key={w}
                    aria-hidden="true">
                    {[...w].map((c, k) => (
                        <b
                            key={k}
                            style={{ "--k": i ? k + 1 : 0 } as CSSProperties}>
                            {c}
                        </b>
                    ))}
                </span>
            ))}
        </h1>
    );
}

/** The face is a mat to flick through. The name is a suggestion until they write their own. */
function Me({ name, madeUp, setName, look, setLook }: HomeProps) {
    const [dir, setDir] = useState(1),
        swipe = useRef<number | null>(null),
        swiped = useRef(false);
    const turn = (n: number) => {
        setDir(n);
        setLook((look + n + FACE_NAMES.length) % FACE_NAMES.length);
        buzz(8);
    };
    const side = (n: number, label: string) => (
        <button
            aria-label={label}
            className={n < 0 ? "left" : "right"}
            onClick={() => {
                // The swipe has already turned it.
                if (!swiped.current) turn(n);
            }}>
            <Arrow left={n < 0} />
        </button>
    );
    return (
        <section
            className="zu-me"
            aria-label="Your seat">
            <div
                className="zu-pick"
                style={{ "--look": lookColour(look) } as CSSProperties}
                onPointerDown={e => {
                    swipe.current = e.clientX;
                    swiped.current = false;
                }}
                onPointerUp={e => {
                    const by = e.clientX - (swipe.current ?? e.clientX);
                    if (Math.abs(by) < 30) return;
                    swiped.current = true;
                    turn(by < 0 ? 1 : -1);
                }}>
                <div className="zu-bigmat">
                    <div
                        key={look}
                        className={`zu-print ${dir > 0 ? "right" : "left"}`}>
                        <Face
                            look={look}
                            bare
                        />
                    </div>
                    <span
                        className="zu-facename"
                        aria-live="polite">
                        {FACE_NAMES[look]}
                    </span>
                </div>
                {side(-1, "Previous face")}
                {side(1, "Next face")}
            </div>
            <label className="zu-name">
                <span>They call you</span>
                <input
                    value={name}
                    placeholder={madeUp}
                    maxLength={16}
                    autoComplete="nickname"
                    spellCheck={false}
                    enterKeyHint="done"
                    onKeyDown={e => e.key === "Enter" && e.currentTarget.blur()}
                    onChange={e => setName(e.target.value)}
                    onFocus={e => e.target.select()}
                />
                <small>{name ? "Sixteen letters, no more." : "or whatever they call you"}</small>
            </label>
        </section>
    );
}

interface JoinProps {
    typo: string;
    online: boolean;
    sit(word: string): void;
    ask(word: string): void;
}
function Join({ typo, online, sit, ask }: JoinProps) {
    const [raw, setRaw] = useState(typo.replaceAll("-", " ").trim()),
        [error, setError] = useState(typo ? "That link has a typo." : ""),
        [busy, setBusy] = useState(false),
        stop = useRef(() => {});
    useEffect(() => () => stop.current(), []);
    const go = (e: FormEvent) => {
        e.preventDefault();
        const w = readWord(raw);
        if (!w)
            return setError(
                raw.trim()
                    ? "No table by that name. Ask again, louder."
                    : "Which table? It's two words."
            );
        if (!online) return sit(w);
        // Nobody should wait at an empty table and think the others are late.
        setBusy(true);
        stop.current();
        stop.current = watchTable(slug(w), seen => {
            stop.current();
            setBusy(false);
            if (seen?.count === 0) ask(w);
            else sit(w);
        });
    };
    const ideas = error
        ? [nearest(raw)].filter(i => i !== null)
        : complete(raw).filter(i => slug(i) !== slug(raw));
    return (
        <form
            className="zu-join"
            onSubmit={go}
            noValidate>
            <label htmlFor="zu-word">or sit down at one</label>
            <div>
                <input
                    id="zu-word"
                    value={raw}
                    placeholder="Knödl-Watschn"
                    autoComplete="off"
                    autoCapitalize="words"
                    spellCheck={false}
                    enterKeyHint="go"
                    aria-describedby="zu-hint"
                    aria-invalid={!!error}
                    onChange={e => {
                        setRaw(e.target.value);
                        setError("");
                    }}
                />
                <button
                    type="submit"
                    disabled={busy}>
                    Join
                </button>
            </div>
            <div
                className={`zu-hint ${error ? "bad" : ""}`}
                id="zu-hint">
                {error && <span role="alert">{error}</span>}
                {ideas.map(i => (
                    <button
                        key={i}
                        type="button"
                        onClick={() => {
                            setRaw(i);
                            setError("");
                            document.getElementById("zu-word")?.focus();
                        }}>
                        {i}
                        {error && "?"}
                    </button>
                ))}
                {!error && !ideas.length && "The two words your friends are shouting."}
            </div>
        </form>
    );
}
