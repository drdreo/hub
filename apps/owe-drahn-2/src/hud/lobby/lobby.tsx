import { useEffect, useState, type CSSProperties } from "react";
import { buzz, query } from "../../../labs/drumherum/shared.tsx";
import { slug } from "../../../labs/drumherum/words.ts";
import { Slip } from "../play/slip.tsx";
import { useCell } from "../../cell.ts";
import { MAX_PLAYERS } from "../../game/engine.ts";
import type { TableExtras } from "../../net/extras.ts";
import type { Director } from "../../stage/director.ts";
import { roundOf } from "../../places/index.ts";
import { chipsOn, columns, news, owesAnswer, readyLabel, stakeTag, standing } from "./lines.ts";
import { Arrow } from "./arrow.tsx";
import { Fitted } from "./fitted.tsx";
import { Mat } from "./mat.tsx";
import { PlaceSheet, PlaceSign } from "./place.tsx";
import { Rules } from "./rules.tsx";
import { Qr, shareLink, ShareSheet } from "./share.tsx";
import { Sheet } from "./sheet.tsx";
import { SoundSwitch } from "./sound.tsx";
import { StakeSheet } from "./stake.tsx";
import { told } from "./told.ts";

interface LobbyProps {
    d: Director;
    x: TableExtras;
    word: string;
    /** What decides about the place when nobody does. */ code?: string;
    /** People who are not real and not bots either. */ madeUp?: (id: string) => boolean;
    leave(): void;
}
type Open = null | "place" | "share" | "stake" | { bet: string | null };

export function Lobby({ d, x, word, code = slug(word), madeUp, leave }: LobbyProps) {
    const v = useCell(d.view),
        me = useCell(d.me),
        err = useCell(d.error),
        stake = useCell(x.stake),
        chips = useCell(x.chips),
        bets = useCell(x.bets),
        picked = useCell(x.place),
        wait = useCell(x.wait),
        changed = useCell(told);
    const [open, setOpen] = useState<Open>(null),
        [said, setSaid] = useState("");
    const close = () => setOpen(null),
        lobby = v.phase === "lobby";
    // Too late for all of it once the round starts.
    useEffect(() => {
        if (lobby) return;
        setOpen(null);
        told.value = null;
    }, [lobby]);
    useEffect(() => {
        if (!said) return;
        const t = setTimeout(() => setSaid(""), 2600);
        return () => clearTimeout(t);
    }, [said]);
    useEffect(() => {
        if (changed?.about !== "place") return;
        const t = setTimeout(() => (told.value = null), 6000);
        return () => clearTimeout(t);
    }, [changed]);

    // Seats have the same ids at every table, so the news must not come along to the next one.
    useEffect(() => () => void (told.value = null), []);

    const people = v.players,
        I = people.find(p => p.id === me),
        name = (id: string) =>
            id === me ? "you" : (people.find(p => p.id === id)?.name ?? "somebody"),
        asked = bets.find(b => b.to === me && b.status === "open"),
        running = bets.filter(b => b.status === "on" && (b.from === me || b.to === me)).length,
        alone = people.length < 2,
        // Whoever has been here longest brings the others. Everybody else came by the link.
        host = alone || people.find(p => !p.bot || madeUp?.(p.id))?.id === me,
        tiles = people.length + (people.length < MAX_PLAYERS ? 1 : 0),
        [few, many] = columns(tiles),
        restaked = changed?.about === "stake";
    const place = { choice: query.get("place") ?? picked, table: code, round: roundOf(v) };
    const invitation = {
        word,
        link: `${window.location.origin}${window.location.pathname}?room=${slug(word)}`,
        name: I?.name ?? "Somebody",
        look: I?.look ?? 0
    };
    const flip = () => {
        // Ready with nobody there, the first bot would start the round.
        if (alone) return setSaid("Against whom?");
        buzz(I?.ready ? 8 : [12, 30, 20]);
        if (restaked) told.value = null;
        d.send({ t: "ready", ready: !I?.ready });
    };
    /** Do it, and let the others know who it was. */
    const change = (about: "stake" | "place", now: () => void) => {
        buzz(6);
        now();
        told.value = null;
        d.send({ t: "signal", kind: about });
    };
    const line = err ?? (said || (changed ? news(changed, name(changed.from), stake, picked) : ""));
    return (
        <main
            className={`zu-lobby ${alone ? "alone" : ""} ${tiles > 10 ? "crowd" : tiles <= 3 ? "few" : ""}`}
            style={{ "--few": few, "--many": many } as CSSProperties}>
            <header className="zu-bar">
                <button
                    className="zu-back"
                    onClick={leave}
                    aria-label="Leave the table">
                    <Arrow left />
                </button>
                <Fitted as="h1">{word}</Fitted>
                <SoundSwitch />
            </header>
            <div className="zu-cloth">
                <PlaceSign
                    {...place}
                    onOpen={() => setOpen("place")}
                />
                {host ? (
                    <section
                        className="zu-scan"
                        aria-label="Bring somebody">
                        <button
                            aria-label="Show the QR code big"
                            onClick={() => setOpen("share")}>
                            <Qr text={invitation.link} />
                        </button>
                        <p>
                            <b>Scan,</b> <b>sit,</b> <b>suffer.</b>
                            {alone && <span>Or shout the name across the room.</span>}
                        </p>
                    </section>
                ) : (
                    <Rules />
                )}
                <ul
                    className="zu-seats"
                    aria-label="Seats">
                    {people.map((p, i) => (
                        <li key={p.id}>
                            <Mat
                                {...{ p, i }}
                                mine={p.id === me}
                                bot={p.bot && !madeUp?.(p.id)}
                                chips={v.round ? chips[p.id] : undefined}
                                stakes={chipsOn(p.id, bets).map(b => ({ ...b, name: name(b.against) }))}
                                onFlip={flip}
                                onBet={() => setOpen({ bet: p.id })}
                                onKick={() => d.send({ t: "removeBot", target: p.id })}
                            />
                        </li>
                    ))}
                    {people.length < MAX_PLAYERS && (
                        <li>
                            <button
                                className="zu-free"
                                aria-label="Put a bot on the next free seat"
                                onClick={() => d.send({ t: "addBot" })}>
                                <b>+</b>
                                bot
                            </button>
                        </li>
                    )}
                </ul>
            </div>
            <footer className="zu-go">
                {/* A question comes first, and takes this place, so nothing moves. */}
                {!asked && (
                    <div className="zu-tags">
                        <button
                            aria-label={`${stakeTag(stake)}. Change the stake.`}
                            onClick={() => setOpen("stake")}>
                            {stakeTag(stake)}
                        </button>
                        {!alone && (
                            <button
                                aria-label={running ? `Bet. ${running} running.` : "Bet"}
                                onClick={() => setOpen({ bet: null })}>
                                Bet
                                {running > 0 && <i>{running}</i>}
                            </button>
                        )}
                        {!alone && <button onClick={() => setOpen("share")}>Share</button>}
                    </div>
                )}
                {asked ? (
                    <div
                        className="zu-asked"
                        role="alertdialog"
                        aria-label="A bet for you">
                        <p>
                            <b>{name(asked.from)}</b> bets {asked.amount} on living longer than you.
                        </p>
                        <button onClick={() => x.answer(asked.id, false)}>Na</button>
                        <button
                            className="strong"
                            onClick={() => {
                                buzz(14);
                                x.answer(asked.id, true);
                            }}>
                            Passt
                        </button>
                    </div>
                ) : (
                    <p
                        className={`zu-line ${err ? "bad" : line ? "loud" : ""}`}
                        role="status">
                        {line ||
                            (wait?.for === "answer" && owesAnswer(bets, name)) ||
                            standing(people, me)}
                    </p>
                )}
                {alone ? (
                    <button
                        className="zu-cta"
                        onClick={() => void shareLink(invitation).then(setSaid)}>
                        Fetch the others
                    </button>
                ) : (
                    <button
                        className={`zu-cta ${I?.ready ? "in" : ""}`}
                        data-act="ready"
                        disabled={!I}
                        onClick={flip}>
                        {readyLabel(!!I?.ready, stake, restaked)}
                    </button>
                )}
            </footer>
            {open === "place" && (
                <PlaceSheet
                    {...place}
                    onPick={id =>
                        id !== picked &&
                        change("place", () => {
                            x.setPlace(id);
                        })
                    }
                    onClose={close}
                />
            )}
            {open === "share" && (
                <ShareSheet
                    invitation={invitation}
                    say={setSaid}
                    onClose={close}
                />
            )}
            {open === "stake" && (
                <StakeSheet
                    stake={stake}
                    set={n => change("stake", () => x.setStake(n))}
                    onClose={close}
                />
            )}
            {open && typeof open === "object" && (
                <Sheet
                    label="Bets"
                    kind="slip"
                    onClose={close}>
                    <Slip
                        key={open.bet}
                        {...{ v, me: me ?? "", x, bets, name }}
                        against={open.bet}
                    />
                    <button
                        className="strong"
                        onClick={close}>
                        Done
                    </button>
                </Sheet>
            )}
        </main>
    );
}
