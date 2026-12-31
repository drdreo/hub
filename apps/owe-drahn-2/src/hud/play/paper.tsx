/** After the round: the evening paper, the rubber stamp for a bet, and who wants another one. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Face } from "../../../labs/drumherum/faces.tsx";
import { buzz, calm, useNow } from "../../../labs/drumherum/shared.tsx";
import { useCell } from "../../cell.ts";
import { present } from "../../game/engine.ts";
import type { TableExtras, Wait } from "../../net/extras.ts";
import type { View } from "../../stage/act.ts";
import { ease } from "../../stage/clock.ts";
import type { Director } from "../../stage/director.ts";
import { Beer } from "./bits.tsx";
import type { Desk } from "./desk.ts";
import { look } from "./people.tsx";
import { list, signed, whoIsIn } from "./rules.ts";
import "./paper.css";

/** How long the table gives everybody, as the server does it. Only the beer needs to know how much a full one is. */
const FULL: Record<Wait["for"], number> = { ready: 9000, answer: 8000 };

/** What the table waits for, and how much of that is left. */
function useWait(x: TableExtras) {
    const wait = useCell(x.wait),
        now = useNow(250, !!wait),
        ms = wait ? Math.min(FULL[wait.for], wait.until - now) : 0;
    return wait && ms > 0
        ? { for: wait.for, left: ms / FULL[wait.for], seconds: Math.ceil(ms / 1000) }
        : null;
}

/** Everybody's mat: upright and in colour when they are in. */
export function In({ v }: { v: View }) {
    return (
        <ul
            className="pl-in"
            aria-hidden="true">
            {present(v).map(p => (
                <li
                    key={p.id}
                    className={p.ready ? "yes" : ""}
                    style={look(p.look)}>
                    <Face
                        look={p.look}
                        bare
                    />
                </li>
            ))}
        </ul>
    );
}
/** One tap and the table knows. As soon as everybody is in it goes on. */
export function Rematch({ d, x, v, me }: { d: Director; x: TableExtras; v: View; me: string }) {
    const bets = useCell(x.bets),
        wait = useWait(x),
        [nudge, setNudge] = useState(0);
    const I = v.players.find(p => p.id === me),
        missing = present(v).filter(p => !p.ready && p.id !== me),
        offer = v.phase === "lobby" ? bets.find(b => b.to === me && b.status === "open") : undefined,
        from = v.players.find(p => p.id === offer?.from);
    if (!I) return <p className="wide">Next round you get a seat.</p>;
    return (
        <button
            className="wide go"
            data-act="ready"
            aria-pressed={I.ready}
            onClick={() => {
                // Starting now would throw the question away.
                if (offer && !I.ready) return setNudge(n => n + 1);
                buzz(14);
                d.send({ t: "ready", ready: !I.ready });
            }}>
            <b>{I.ready ? "You're in" : "Revanche!"}</b>
            <small
                key={nudge}
                className={nudge && offer ? "nudge" : ""}>
                {offer && from && !I.ready
                    ? `${from.name} wants an answer first`
                    : !I.ready
                      ? "same people, same mistakes"
                      : missing.length > 2
                        ? `waiting for ${missing.length} more`
                        : missing.length
                          ? `waiting for ${list(missing.map(p => p.name))}`
                          : wait?.for === "answer"
                            ? `one bet is still open, ${wait.seconds} s`
                            : "here we go"}
            </small>
        </button>
    );
}
/** Who is in, or, more urgent, somebody who wants to bet. */
function Waiting({ x, v, me }: { x: TableExtras; v: View; me: string }) {
    const offer = useCell(x.bets).find(b => b.to === me && b.status === "open"),
        from = v.players.find(p => p.id === offer?.from),
        wait = useWait(x),
        beer = wait && (
            <Beer
                left={wait.left}
                seconds={wait.seconds}
            />
        );
    if (!offer || !from || v.phase !== "lobby")
        return (
            <div className="waiting">
                <In v={v} />
                <p role="status">{whoIsIn(v)}</p>
                {beer}
            </div>
        );
    return (
        <div
            className="waiting asked"
            role="alertdialog"
            aria-label="A bet for you">
            <p>
                <b>{from.name}</b> bets {offer.amount} on outliving you.
            </p>
            {beer}
            <button onClick={() => x.answer(offer.id, false)}>Na</button>
            <button
                className="yes"
                onClick={() => x.answer(offer.id, true)}>
                Passt
            </button>
        </div>
    );
}

interface Props {
    d: Director;
    x: TableExtras;
    desk: Desk;
}
/** The front page and the rubber stamp, above everything else. */
export function Front({ d, x, desk }: Props) {
    const paper = useCell(desk.paper),
        stamp = useCell(desk.stamp),
        v = useCell(d.view),
        chips = useCell(x.chips),
        stake = useCell(x.stake),
        me = useCell(d.me) ?? "";
    const sheet = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!stamp) return;
        const t = setTimeout(() => (desk.stamp.value = null), 2200);
        return () => clearTimeout(t);
    }, [stamp, desk]);
    useLayoutEffect(() => {
        const el = sheet.current;
        if (!paper || !el) return;
        el.focus({ preventScroll: true });
        if (calm()) return;
        el.style.transform = "scale(0)";
        // Every black-and-white film: the paper spins in.
        void d.clock.tween(
            950,
            k => (el.style.transform = `rotate(${(1 - k) * -1080}deg) scale(${0.04 + k * 0.96})`),
            ease.out
        );
    }, [paper, d]);
    const rows = [...v.players].sort((a, b) => (chips[b.id] ?? 0) - (chips[a.id] ?? 0)),
        fold = () => (desk.paper.value = null),
        // Your own comes first. Nobody looks for anybody else's before that.
        dead = paper
            ? [...paper.dead].sort((a, b) => Number(b.who.id === me) - Number(a.who.id === me))
            : [];
    return (
        <div className="zs">
            {stamp && (
                <p
                    key={stamp.key}
                    className={`zs-stamp ${stamp.n > 0 ? "won" : "lost"}`}
                    role="status">
                    <b>{signed(stamp.n)}</b>
                    {stamp.why}
                </p>
            )}
            {paper && (
                <div
                    className="zs-desk"
                    role="dialog"
                    aria-modal="true"
                    aria-label={`The round in the paper. ${paper.headline}`}
                    onKeyDown={e => e.key === "Escape" && fold()}>
                    <div
                        className="zs-paper"
                        tabIndex={-1}
                        ref={sheet}>
                        <div className="page">
                            <header>
                                <h1>Stammtisch-Bote</h1>
                                <p>
                                    <span>Round {paper.round}</span>
                                    <span>Independent, mostly sober</span>
                                    <span>Stake {stake}</span>
                                </p>
                            </header>
                            <div className="lead">
                                <h2>{paper.headline}</h2>
                                <figure style={look(paper.winner.look)}>
                                    <Face
                                        look={paper.winner.look}
                                        bare
                                    />
                                </figure>
                                <p>{paper.deck}</p>
                            </div>
                            {paper.bill && (
                                <div className="bill">
                                    <ul>
                                        {paper.bill.lines.map(l => (
                                            <li key={l.what}>
                                                {l.what} <b>{signed(l.n)}</b>
                                            </li>
                                        ))}
                                    </ul>
                                    <p>
                                        Tonight{paper.bill.place && `, ${paper.bill.place}`}{" "}
                                        <b>{signed(paper.bill.total)}</b>
                                    </p>
                                </div>
                            )}
                            {paper.gossip.length > 0 && (
                                <p className="gossip">{paper.gossip.slice(0, 3).join(" ")}</p>
                            )}
                            <div className="stories">
                                {paper.awards.map(a => (
                                    <article key={a.title}>
                                        <Face look={a.who.look} />
                                        <h3>{a.title}</h3>
                                        <p>
                                            <b>{a.who.name}.</b> {a.line}
                                        </p>
                                    </article>
                                ))}
                            </div>
                            <div className="back">
                                <section>
                                    <h3>Deaths</h3>
                                    <ul className="parte">
                                        {dead.map(o => (
                                            <li
                                                key={o.who.id}
                                                className={o.who.id === me ? "me" : ""}>
                                                <b>† {o.who.id === me ? "You" : o.who.name}</b> {o.line}
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                                <section>
                                    <h3>League table</h3>
                                    <table>
                                        <thead>
                                            <tr>
                                                <th>Name</th>
                                                <th>Wins</th>
                                                <th>Chips</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {rows.map(p => (
                                                <tr
                                                    key={p.id}
                                                    className={p.id === me ? "me" : ""}>
                                                    <td>{p.name}</td>
                                                    <td>{p.wins}</td>
                                                    <td>{signed(chips[p.id] ?? 0)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </section>
                            </div>
                        </div>
                        <footer>
                            <Waiting {...{ x, v, me }} />
                            <Rematch {...{ d, x, v, me }} />
                            <button
                                className="fold"
                                aria-label="Fold the paper"
                                onClick={fold}>
                                Fold
                            </button>
                        </footer>
                    </div>
                </div>
            )}
        </div>
    );
}
