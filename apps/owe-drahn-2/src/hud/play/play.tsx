/** The controls while a round is on: the count, whose turn it is, how many lives everybody has, and what you can do. */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { THINGS } from "../../../labs/drumherum/flings.ts";
import { buzz, useNow } from "../../../labs/drumherum/shared.tsx";
import { Cell, useCell } from "../../cell.ts";
import type { Player } from "../../game/engine.ts";
import type { LinkStatus } from "../../net/client.ts";
import type { TableExtras } from "../../net/extras.ts";
import type { Director } from "../../stage/director.ts";
import { BetChip, Beer, Chip, Kills, LifeDie, LockMark } from "./bits.tsx";
import { Count } from "./count.tsx";
import { tagged, useLayout, type Desk } from "./desk.ts";
import { In, Rematch } from "./paper.tsx";
import { Roster, Strip, Tag, type Turn } from "./people.tsx";
import {
    after,
    fact,
    hot,
    kills,
    lives,
    locked,
    queue,
    riding,
    signed,
    spoken,
    victims,
    whoIsIn
} from "./rules.ts";
import { More, Victims, type Heckle, type Tab } from "./sheet.tsx";
import "./play.css";

/** Taps this soon after the turn changed were meant for something else. */
const GUARD = 350,
    ARMED = 250,
    /** From here on the beer runs out. */ LAST = 15_000,
    SLEEPY = 8000,
    KNOCK_AGAIN = 3000;

/** A table in this tab has no line that could break. */
const STILL = new Cell<LinkStatus>("open");

interface Props {
    d: Director;
    x: TableExtras;
    desk: Desk;
    /** The count as the table shows it, which is later than the server knows it. */ shown: Cell<number>;
    /** No other screen takes care of getting ready. */ lobby?: boolean;
}

export function Play({ d, x, desk, shown, lobby }: Props) {
    const v = useCell(d.view),
        me = useCell(d.me) ?? "",
        error = useCell(d.error),
        news = useCell(desk.news),
        moved = useCell(desk.moved),
        bets = useCell(x.bets),
        chips = useCell(x.chips),
        stake = useCell(x.stake),
        count = useCell(shown),
        calls = useCell(desk.calls),
        missed = useCell(desk.missed),
        lost = useCell(x.link ?? STILL) === "retrying",
        reading = useCell(desk.paper) !== null,
        at = useLayout();
    const [tab, setTab] = useState<Tab>("say"),
        [open, setOpen] = useState(false),
        [pinned, setPinned] = useState<string | null>(null),
        [hoarse, setHoarse] = useState(false),
        [armed, setArmed] = useState(false),
        /** What I just asked for. The table has not answered yet. */ [asked, setAsked] = useState(""),
        [tip, setTip] = useState<string | null>(null);

    const playing = v.phase === "playing",
        I = v.players.find(p => p.id === me),
        others = v.players.filter(p => p.id !== me),
        roller = playing ? v.players.find(p => p.id === v.turn) : undefined,
        alive = playing && !!I?.lives,
        mine = alive && v.turn === me,
        /** The buttons work: nothing is in the air any more. */ live = mine && !v.busy && !lost,
        /** Dead or without a seat: all there is to do is to guess and to shout. */ below =
            playing && !alive,
        guessing = below && !!roller?.lives && !v.choosing && hot(count) && !lost,
        picking = live && v.choosing,
        crowd = !tagged(v.players.length, at),
        named = v.phase !== "lobby" || !!lobby,
        target =
            others.find(p => p.id === pinned) ??
            others.find(p => p.id === v.turn) ??
            others.find(p => p.lives) ??
            others[0];
    const turn = useTurn(d, desk, roller);
    const panel = useFit(desk);

    /** How high it was when the die left the cup. */
    const [risky, setRisky] = useState(false);
    useEffect(() => {
        if (!moved) setRisky(hot(v.total));
    }, [moved, v.total]);

    // The first moment after a change belongs to whatever the thumb was doing before.
    const guard = useRef(0),
        phase = `${v.turn} ${picking}`;
    useLayoutEffect(() => void (guard.current = performance.now() + GUARD), [phase]);
    useEffect(() => setAsked(""), [phase, v.rolls, v.busy]);
    useEffect(() => {
        if (mine) setOpen(false);
    }, [mine]);

    const say = useCallback((text: string) => setTip(text), []);
    useEffect(() => {
        if (!tip) return;
        const t = setTimeout(() => setTip(null), 2600);
        return () => clearTimeout(t);
    }, [tip]);

    const act = (what: "roll" | "owe", go = false) => {
        if (!live || asked || (!go && performance.now() < guard.current)) return;
        if (what === "owe") {
            const no = locked(v.total, I.lives);
            if (v.choosing) return;
            if (no) return say(no.long);
        }
        buzz(12);
        setAsked(what);
        d.send({ t: what });
        // The line may be down. Nobody should have to look at a button that is stuck.
        setTimeout(() => setAsked(""), 2500);
    };
    const pick = (id: string) => {
        if (!picking || asked || performance.now() < guard.current) return false;
        buzz(12);
        setAsked("choose");
        d.send({ t: "choose", target: id });
        setTimeout(() => setAsked(""), 2500);
        return true;
    };

    // Rolling ahead of time, for the rolls that cannot kill.
    const canArm = alive && !mine && !hot(v.total) && !hot(count);
    useEffect(() => {
        if (!armed) return;
        if (!alive) return setArmed(false);
        if (hot(v.total) && hot(count)) {
            setArmed(false);
            say(`${count} already. Now you decide yourself.`);
        } else if (mine && v.choosing) setArmed(false);
        else if (live && !hot(v.total)) {
            const t = setTimeout(() => {
                setArmed(false);
                act("roll", true);
            }, ARMED);
            return () => clearTimeout(t);
        }
        return;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [armed, alive, mine, live, v.total, v.choosing, count]);

    /** Nobody would hear it. */
    const mute = hoarse || lost;
    const heckle: Heckle = (kind, k) => {
        if (mute || !target || !I) return;
        buzz(10);
        d.send({ t: "signal", kind, data: { k, to: target.id } });
        setHoarse(true);
        // Get out of the way, or you miss it land.
        setOpen(false);
        setPinned(null);
        setTimeout(() => setHoarse(false), 700);
    };
    const knocked = useRef(0);
    const tap = (p: Player) => {
        if (picking || p.id === me) return;
        if (turn.sleepy && p.id === v.turn) {
            if (Date.now() - knocked.current < KNOCK_AGAIN) return;
            knocked.current = Date.now();
            buzz([12, 60, 12]);
            d.send({ t: "signal", kind: "knock", data: { to: p.id } });
            return;
        }
        setPinned(p.id);
        setTab("say");
        setOpen(true);
    };
    const shut = () => {
        setOpen(false);
        setPinned(null);
    };

    /** The dead tell everybody. Without a seat the server does not pass anything on, so that stays here. */
    const guess = (now: "lives" | "dies") => {
        if (v.busy || moved || calls.now === now) return;
        buzz(10);
        desk.calls.value = { ...calls, now };
        if (I) d.send({ t: "signal", kind: "call", data: { dies: now === "dies", roll: v.rolls } });
    };
    useEffect(() => {
        if (!missed) return;
        const t = setTimeout(() => (desk.missed.value = ""), 9000);
        return () => clearTimeout(t);
    }, [missed, desk]);

    const field = victims(v, me);
    useKeys(playing && !reading, e => {
        if (e === "roll") act("roll");
        else if (e === "owe") act("owe");
        else if (field[e - 1]) pick(field[e - 1]!.id);
    });

    const pay = bets.find(b => b.to === me && b.status === "open"),
        call =
            mine && picking
                ? "Down to 0."
                : mine && !moved
                  ? `${I.name}, du bist!`
                  : turn.sleepy && roller && roller.id !== me
                    ? "Asleep? Tap the name and knock."
                    : guessing && !moved && !news.includes("on this")
                      ? `Does ${roller.name} live?`
                      : "",
        line = lost ? "Trying again." : (error ?? tip ?? (call || news)),
        mybets = riding(bets, me);
    return (
        <div
            className={`pl ${at} ${mine ? "mine" : ""} ${crowd ? "crowd" : ""} ${lost ? "lost" : ""} ${
                v.phase === "lobby" ? "waiting" : ""
            }`}
            inert={reading || (v.phase === "lobby" && !lobby)}>
            <p
                className="pl-ears"
                aria-live="polite">
                {error ??
                    tip ??
                    (mine && !moved ? spoken(v, count, me) : picking ? spoken(v, 0, me) : news)}
            </p>
            {open && !picking && (
                <div
                    className="pl-away"
                    onPointerDown={shut}
                />
            )}
            <section
                className="pl-panel"
                ref={panel}
                aria-label="Controls">
                <Edge />
                {crowd && at === "stack" && named && (
                    <Strip
                        {...{ v, me, turn, bets }}
                        onTap={tap}
                    />
                )}
                {open && !picking && (
                    <More
                        {...{ v, me, x, bets, chips, stake, tab, setTab, target, hoarse: mute }}
                        onHeckle={heckle}
                        onClose={shut}
                    />
                )}
                {picking && (
                    <Victims
                        all={field}
                        keys={at === "desk"}
                        onPick={pick}
                    />
                )}
                <div
                    className="pl-core"
                    key={mine ? "mine" : "theirs"}>
                    {lobby && pay && !reading && v.phase === "lobby" && (
                        <div
                            className="zs-asked"
                            role="alertdialog"
                            aria-label="A bet for you">
                            <p>
                                <b>{others.find(p => p.id === pay.from)?.name}</b> bets {pay.amount} on
                                living longer than you.
                            </p>
                            <button onClick={() => x.answer(pay.id, false)}>Na</button>
                            <button
                                className="yes"
                                onClick={() => x.answer(pay.id, true)}>
                                Passt
                            </button>
                        </div>
                    )}
                    <div className="pl-news">
                        <p className={error || tip ? "tip" : call && mine ? "call" : ""}>{line}</p>
                        {mine && turn.clock ? (
                            <Beer {...turn.clock} />
                        ) : (
                            (!mine || at === "side") &&
                            (below && calls.all > 0 ? (
                                <span>
                                    Undertaker: {calls.right} of {calls.all}
                                </span>
                            ) : (
                                I && (
                                    <span>
                                        You <LifeDie lives={I.lives} />
                                        {mybets > 0 && (
                                            <BetChip
                                                n={mybets}
                                                title={`${mybets} chips in bets on this round`}
                                            />
                                        )}
                                    </span>
                                )
                            ))
                        )}
                    </div>
                    <div className={`pl-row ${mine ? "own" : I ? "" : "watch"} ${v.phase}`}>
                        {v.phase === "over" ? (
                            <In v={v} />
                        ) : !mine && I ? (
                            <>
                                <button
                                    className="thing"
                                    aria-label={`Throw a tomato at ${target?.name ?? "nobody"}`}
                                    aria-disabled={mute}
                                    onClick={() => heckle("toss", "tomato")}
                                    dangerouslySetInnerHTML={{ __html: THINGS.tomato.air }}
                                />
                                <button
                                    aria-disabled={mute}
                                    onClick={() => heckle("say", "trau")}>
                                    Trau di!
                                </button>
                                <button
                                    aria-disabled={mute}
                                    onClick={() => heckle("say", "owe")}>
                                    Drah owe!
                                </button>
                            </>
                        ) : (
                            <>
                                {I && (
                                    <span className="lives">
                                        <LifeDie lives={I.lives} />
                                        {mybets > 0 ? (
                                            <BetChip
                                                n={mybets}
                                                title={`${mybets} chips in bets on this round`}
                                            />
                                        ) : (
                                            lives(I.lives)
                                        )}
                                    </span>
                                )}
                                <button
                                    className="money"
                                    aria-label={`Your chips: ${signed(chips[me] ?? 0)}. Open the table.`}
                                    onClick={() => {
                                        setTab("tally");
                                        setOpen(true);
                                    }}>
                                    <Chip />
                                    {signed(chips[me] ?? 0)}
                                </button>
                            </>
                        )}
                        {v.phase === "over" ? (
                            <p role="status">{whoIsIn(v)}</p>
                        ) : (
                            <button
                                className="more"
                                aria-expanded={open}
                                onClick={() => {
                                    if (!open && !I) setTab("bet");
                                    if (open) shut();
                                    else setOpen(true);
                                }}>
                                {open ? "less" : I ? "more" : "Bets"}
                            </button>
                        )}
                    </div>
                    <div className="pl-act">
                        {lost ? (
                            <p className="wide">
                                <b>Lost the line</b>
                                <small>
                                    {alive
                                        ? "A bot rolls for you until you're back."
                                        : "It comes back by itself."}
                                </small>
                            </p>
                        ) : v.phase === "lobby" ? (
                            lobby && (
                                <button
                                    className="wide roll"
                                    data-act="ready"
                                    aria-pressed={!!I?.ready}
                                    onClick={() => d.send({ t: "ready", ready: !I?.ready })}>
                                    <b>{I?.ready ? "Waiting for the others" : "Ready"}</b>
                                    <small>{stake} chips each, winner takes the lot</small>
                                </button>
                            )
                        ) : v.phase === "over" ? (
                            <Rematch {...{ d, x, v, me }} />
                        ) : picking ? (
                            <button
                                className="wide roll"
                                data-act="roll"
                                data-asked={asked === "roll" || undefined}
                                onClick={() => act("roll")}>
                                <b>Or roll yourself</b>
                                <small>nothing kills at 0</small>
                            </button>
                        ) : mine && moved ? (
                            // What would kill the next one is none of my business while my own die is still out.
                            <p className="wide">
                                <b>
                                    {v.choosing
                                        ? "Down it goes"
                                        : risky
                                          ? "Hold your breath"
                                          : "Rolling"}
                                </b>
                                {v.choosing && <small>then you pick who goes</small>}
                            </p>
                        ) : mine ? (
                            <Buttons
                                {...{ count, asked, live, own: I.lives }}
                                keys={at === "desk"}
                                onAct={act}
                            />
                        ) : guessing ? (
                            (["lives", "dies"] as const).map(k => (
                                <button
                                    key={k}
                                    className={`call ${k}`}
                                    aria-pressed={calls.now === k}
                                    disabled={v.busy || moved}
                                    onClick={() => guess(k)}>
                                    <b>{k === "lives" ? "Lives" : "Dies"}</b>
                                    <small>
                                        <Kills
                                            dice={[1, 2, 3, 4, 5, 6].filter(
                                                n => kills(count).includes(n) === (k === "dies")
                                            )}
                                        />
                                    </small>
                                </button>
                            ))
                        ) : canArm ? (
                            <button
                                className="wide arm"
                                aria-pressed={armed}
                                onClick={() => {
                                    buzz(armed ? 6 : 14);
                                    setArmed(a => !a);
                                }}>
                                <b>{armed ? "It rolls by itself" : "Roll as soon as it's me"}</b>
                                <small>
                                    {armed ? "unless it's 10 by then. Tap to stop." : whoNext(v, me)}
                                </small>
                            </button>
                        ) : (
                            <p className="wide">
                                <b>{roller ? `${roller.name} rolls` : ""}</b>
                                <small>
                                    {alive
                                        ? after(v, me)
                                        : `${I ? "You're dead" : "You're watching"}. ${fact(v)}.`}
                                </small>
                            </p>
                        )}
                    </div>
                </div>
            </section>
            {missed && (
                <button
                    className="pl-missed"
                    onClick={() => (desk.missed.value = "")}>
                    {missed}
                </button>
            )}
            {named && (
                <Count
                    n={count}
                    live={playing}
                />
            )}
            {!crowd &&
                named &&
                !picking &&
                others.map(p => (
                    <Tag
                        key={p.id}
                        {...{ p, v, me, turn, desk, bets }}
                        onTap={tap}
                    />
                ))}
            {crowd && at === "side" && named && (
                <Strip
                    {...{ v, me, turn, bets }}
                    onTap={tap}
                />
            )}
            {at === "desk" && named && (
                <Roster
                    {...{ v, me, turn, chips, bets }}
                    onTap={tap}
                />
            )}
        </div>
    );
}
const whoNext = (v: Parameters<typeof queue>[0], me: string) => {
    const now = queue(v)[0];
    return now ? `${now.name} rolls, ${after(v, me)}` : "";
};

interface ButtonsProps {
    count: number;
    own: number;
    asked: string;
    live: boolean;
    keys: boolean;
    onAct(what: "roll" | "owe"): void;
}
/** The two that matter. Always in the same place, and nobody's name on them. */
function Buttons({ count, own, asked, live, keys, onAct }: ButtonsProps) {
    const no = locked(count, own),
        dice = kills(count);
    return (
        <>
            <button
                className="roll"
                data-act="roll"
                data-asked={asked === "roll" || undefined}
                disabled={!live}
                onClick={() => onAct("roll")}>
                <b>
                    Roll
                    {keys && <kbd aria-hidden="true">space</kbd>}
                </b>
                {dice.length ? (
                    <small>
                        <Kills dice={dice} /> {dice.length > 1 ? "kill" : "kills"}
                    </small>
                ) : (
                    <small>nothing kills yet</small>
                )}
            </button>
            {no ? (
                <button
                    className="owe locked"
                    aria-disabled="true"
                    onClick={() => onAct("owe")}>
                    <b>Owe drahn</b>
                    <small>
                        <LockMark />
                        {no.short}
                    </small>
                </button>
            ) : (
                <button
                    className="owe"
                    data-act="owe"
                    data-asked={asked === "owe" || undefined}
                    disabled={!live}
                    aria-label={`Owe drahn. One life: ${count} goes to 0, your die from ${own} to ${
                        own - 1
                    }. Then pick who goes.`}
                    onClick={() => onAct("owe")}>
                    <b>
                        Owe drahn
                        {keys && <kbd aria-hidden="true">O</kbd>}
                    </b>
                    <small className="price">
                        <span>{count} &rarr; 0</span>
                        <span>
                            <LifeDie lives={own} />
                            &rarr;
                            <LifeDie lives={own - 1} />
                        </span>
                    </small>
                    <small>1 life, then you pick</small>
                </button>
            )}
        </>
    );
}

/** The panel is a slip torn off a waiter's pad. */
function Edge() {
    const id = useId();
    return (
        <svg
            className="pl-edge"
            aria-hidden="true">
            <defs>
                <pattern
                    id={id}
                    width="16"
                    height="14"
                    patternUnits="userSpaceOnUse">
                    <path d="M-8 24V9.5L0 9.5 8 3 16 9.5 24 3V24Z" />
                </pattern>
            </defs>
            <rect
                width="100%"
                height="14"
                fill={`url(#${id})`}
            />
        </svg>
    );
}

/** Tells the camera what is covered. The panel turns over in 3D, so its box is worked out from its place, not its look. */
function useFit(desk: Desk) {
    const panel = useRef<HTMLElement>(null);
    useLayoutEffect(() => {
        const el = panel.current!,
            fit = () => {
                const stack = el.parentElement!.classList.contains("stack"),
                    list = el.parentElement!.querySelector<HTMLElement>(
                        ":scope > :is(.pl-roster, .pl-strip)"
                    );
                desk.floor = stack ? el.offsetTop - 14 : window.innerHeight - 8;
                desk.right = stack ? window.innerWidth : el.offsetLeft - 6;
                desk.left = !stack && list ? list.offsetLeft + list.offsetWidth : 0;
                const core = el.querySelector<HTMLElement>(".pl-core")?.offsetHeight ?? 190;
                el.style.setProperty("--core", `${core}px`);
                el.style.setProperty("--above", `${el.offsetTop}px`);
            };
        const ro = new ResizeObserver(fit),
            mo = new MutationObserver(fit);
        ro.observe(el);
        ro.observe(document.body);
        // The list at the left comes and goes, and the layout is a class.
        mo.observe(el.parentElement!, {
            childList: true,
            attributes: true,
            attributeFilter: ["class"]
        });
        window.addEventListener("resize", fit);
        fit();
        return () => {
            ro.disconnect();
            mo.disconnect();
            window.removeEventListener("resize", fit);
        };
    }, [desk]);
    return panel;
}

/** How long whoever rolls has been silent, and how long they have left. */
function useTurn(d: Director, desk: Desk, roller: Player | undefined): Turn {
    const v = useCell(d.view),
        deadline = useCell(d.deadline),
        moved = useCell(desk.moved),
        [since, setSince] = useState(Date.now);
    const waits = !!roller && !roller.bot && !v.busy && (!moved || v.choosing);
    useEffect(() => setSince(Date.now()), [v.turn, v.busy, v.choosing]);
    const now = useNow(250, waits),
        left = deadline === null ? Infinity : deadline - now;
    return {
        sleepy: waits && now - since > SLEEPY,
        clock:
            waits && left < LAST
                ? { left: Math.max(0, left / LAST), seconds: Math.max(0, Math.ceil(left / 1000)) }
                : null
    };
}

function useKeys(on: boolean, press: (what: "roll" | "owe" | number) => void) {
    const latest = useRef(press);
    useLayoutEffect(() => void (latest.current = press));
    useEffect(() => {
        if (!on) return;
        const down = (e: KeyboardEvent) => {
            const el = e.target as HTMLElement;
            if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
            if (el.closest("input, textarea, select, dialog, [contenteditable]")) return;
            const k = e.key.toLowerCase();
            // On a button, space already means that button.
            if (k === " " && el.closest("button, a")) return;
            if (k === " " || k === "r") latest.current("roll");
            else if (k === "o") latest.current("owe");
            else if (/^[1-9]$/.test(k)) latest.current(Number(k));
            else return;
            e.preventDefault();
        };
        window.addEventListener("keydown", down);
        return () => window.removeEventListener("keydown", down);
    }, [on]);
}
