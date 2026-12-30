import {
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type CSSProperties,
    type PointerEvent as RPointer
} from "react";
import { createRoot } from "react-dom/client";
import { Cell, useCell } from "../../src/cell.ts";
import { LIMIT, OWE_MIN, START_LIVES, type Player, type Throw } from "../../src/game/engine.ts";
import { runLab } from "../../src/labs/lab.ts";
import type { LinkStatus } from "../../src/net/client.ts";
import type { View } from "../../src/stage/act.ts";
import type { Director } from "../../src/stage/director.ts";
import { Face, lookColour } from "./faces.tsx";
import { frame } from "./frame.ts";
import { buzz, fonts, list, memory, query, useNow } from "./shared.tsx";
import "./daumen.css";

/* The dial: 0 bottom left, 15 just past the top right, and everything after that is red. */
const A0 = -147,
    STEP = 14,
    MAX = 21;
const angle = (n: number) => A0 + n * STEP;
const at = (r: number, a: number) =>
    [r * Math.sin((a * Math.PI) / 180), -r * Math.cos((a * Math.PI) / 180)] as const;
const arc = (r: number, a: number, b: number) =>
    `M${at(r, a).join(" ")}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${at(r, b).join(" ")}`;
const killers = (total: number) => [1, 2, 4, 5, 6].filter(d => total + d > LIMIT);
/** What the regulars at the bar would say, by how many numbers kill. */
const MOOD = [
    "Geht scho.",
    "Geht scho no.",
    "Schau ma moi.",
    "Na servas.",
    "Bist deppert?",
    "Pfiat di."
];

export function start() {
    fonts("Dela+Gothic+One", "Familjen+Grotesk:wght@500;700");
    const link = new Cell<LinkStatus>((query.get("link") as LinkStatus | null) ?? "open");
    const lab = runLab({
        extra: [frame()],
        hud: (d, el) =>
            createRoot(el).render(
                <Daumen
                    d={d}
                    link={link}
                />
            )
    });
    Object.assign(lab, { link });
}

/** Living players from me on, so the number is "how many before you". */
function turnsUntil(v: View, me: string) {
    const i = v.players.findIndex(p => p.id === v.turn);
    if (i < 0) return -1;
    let n = 0;
    for (let k = 1; k <= v.players.length; k++) {
        const p = v.players[(i + k) % v.players.length]!;
        if (p.id === me) return p.lives ? n : -1;
        if (p.lives) n++;
    }
    return -1;
}
const nextUp = (v: View) => {
    const i = v.players.findIndex(p => p.id === v.turn);
    if (i < 0) return null;
    for (let k = 1; k < v.players.length; k++) {
        const p = v.players[(i + k) % v.players.length]!;
        if (p.lives) return p.id;
    }
    return null;
};

function Daumen({ d, link }: { d: Director; link: Cell<LinkStatus> }) {
    const v = useCell(d.view),
        me = useCell(d.me) ?? "",
        error = useCell(d.error),
        net = useCell(link);
    const [hints, setHints] = useState(() => memory.get("hints") !== "off");
    const [aim, setAim] = useState<string | null>(null);
    const [note, setNote] = useState("");
    const I = v.players.find(p => p.id === me),
        mine = v.phase === "playing" && v.turn === me && !v.busy && net === "open",
        picking = v.phase === "playing" && v.turn === me && v.choosing,
        victims = picking ? v.players.filter(p => p.lives && p.id !== me) : [];
    const tell = (s: string) => {
        setNote(s);
        setTimeout(() => setNote(o => (o === s ? "" : o)), 2200);
    };
    const why = v.choosing
        ? "Down it is"
        : I?.lives === 1
          ? "Last life. Not for sale."
          : v.total < OWE_MIN
            ? `Turns down from ${OWE_MIN} up`
            : "";
    const act = {
        roll: (t?: Throw) => mine && (buzz(18), d.send({ t: "roll", throw: t })),
        owe: () => {
            if (!mine || v.choosing) return;
            if (why) return tell(why);
            buzz([30, 40, 60]);
            d.send({ t: "owe" });
        },
        choose: (id: string) => mine && v.choosing && (buzz(24), d.send({ t: "choose", target: id })),
        ready: () => d.send({ t: "ready", ready: !I?.ready })
    };
    const acts = useRef({ act, victims, v });
    acts.current = { act, victims, v };
    useEffect(() => {
        const key = (e: KeyboardEvent) => {
            if (e.repeat || e.metaKey || e.ctrlKey || (e.target as HTMLElement).tagName === "INPUT")
                return;
            const { act, victims, v } = acts.current;
            const onButton = (e.target as HTMLElement).tagName === "BUTTON";
            if (e.key === " " && !onButton) {
                e.preventDefault();
                if (v.phase === "lobby") act.ready();
                else act.roll();
            } else if (e.key === "o" || e.key === "ArrowDown") act.owe();
            else if (/^[1-7]$/.test(e.key) && victims[+e.key - 1]) act.choose(victims[+e.key - 1]!.id);
        };
        addEventListener("keydown", key);
        return () => removeEventListener("keydown", key);
    }, []);

    const dead = killers(v.total),
        wait = turnsUntil(v, me),
        actor = v.players.find(p => p.id === v.turn);
    let line: string,
        sub = "";
    if (net !== "open") {
        line = net === "retrying" ? "Lost the line. Dialling again." : "You left the table.";
        sub = net === "retrying" ? "Your seat stays warm." : "";
    } else if (v.phase === "lobby") {
        const slow = v.players.filter(p => !p.ready && p.id !== me);
        line = I?.ready ? "You're in." : "Push the knob when ready.";
        sub = I?.ready && slow.length ? `Waiting for ${list(slow.map(p => p.name))}.` : "";
    } else if (v.phase === "over") {
        line =
            v.winner === me
                ? "You're the last one standing."
                : `${v.players.find(p => p.id === v.winner)?.name} is the last one standing.`;
        sub = v.winner === me ? "Leiwand." : "Next round's yours. Surely.";
    } else if (picking) {
        line = "Who has to go next?";
        sub = "Tap a victim, or roll it yourself.";
    } else if (v.turn === me) {
        line = hints ? MOOD[dead.length]! : "Your turn.";
        sub = !hints
            ? v.total >= OWE_MIN && !why
                ? "Push to roll, or turn it down."
                : "Push to roll."
            : dead.length
              ? `${list(dead)} ${dead.length > 1 ? "kill" : "kills"} you.`
              : "Nothing can kill you yet.";
    } else {
        line = `${actor?.name ?? "Somebody"}'s turn.`;
        sub =
            I && !I.lives
                ? "You're dead. Put your thumb up, it's free now."
                : wait === 0
                  ? "You're next."
                  : wait > 0
                    ? `${wait} before you.`
                    : "";
    }
    const toast = error ?? note;
    return (
        <div className={`da ${hints ? "" : "nohints"}`}>
            <Rail
                v={v}
                me={me}
            />
            <div
                className="da-kitchen"
                style={
                    {
                        "--risk": hints && v.turn === me && !v.choosing ? dead.length : 0
                    } as CSSProperties
                }>
                {victims.length > 0 && (
                    <ul
                        className={`da-victims n${victims.length}`}
                        aria-label="Pick who goes next">
                        {victims.map((p, i) => (
                            <li key={p.id}>
                                <button
                                    data-act="choose"
                                    data-id={p.id}
                                    disabled={!mine}
                                    className={aim === p.id ? "aimed" : ""}
                                    style={{ "--look": lookColour(p.look) } as CSSProperties}
                                    onClick={() => act.choose(p.id)}>
                                    <Face
                                        look={p.look}
                                        bare
                                    />
                                    <span>{p.name}</span>
                                    <kbd>{i + 1}</kbd>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
                <section
                    className="da-panel"
                    aria-label="Controls">
                    <Fuse
                        d={d}
                        on={v.phase === "playing" && v.turn === me}
                    />
                    <div
                        className={`da-line ${toast ? "bad" : ""}`}
                        role="status">
                        <strong>{toast || line}</strong>
                        <span>{toast ? "\u00a0" : sub || "\u00a0"}</span>
                    </div>
                    <div className="da-stage">
                        <Dial
                            {...{ v, mine, picking, hints, why, setAim }}
                            meReady={!!I?.ready}
                            deadMe={!!I && !I.lives}
                            {...act}
                        />
                        <button
                            className="da-switch"
                            role="switch"
                            aria-checked={hints}
                            onClick={() => {
                                memory.set("hints", hints ? "off" : "on");
                                setHints(!hints);
                            }}>
                            <i />
                            odds
                        </button>
                        <span className={`da-pilot ${net}`}>
                            <i />
                            {net === "open" ? "line" : net === "retrying" ? "redial" : "off"}
                        </span>
                    </div>
                </section>
            </div>
        </div>
    );
}

const flame = "M6 0c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 1 1 1 2 2 2 1-3-1-5 1-9z";
function Rail({ v, me }: { v: View; me: string }) {
    const next = nextUp(v),
        n = v.players.length;
    return (
        <ol
            className="da-rail"
            style={{ "--cols": n > 4 ? Math.ceil(n / 2) : n } as CSSProperties}
            aria-label="Players in turn order">
            {v.players.map(p => (
                <li
                    key={p.id}
                    className={`${p.lives ? "" : "dead"} ${v.turn === p.id ? "turn" : ""}`}
                    style={{ "--look": lookColour(p.look) } as CSSProperties}
                    aria-current={v.turn === p.id || undefined}>
                    <Face
                        look={p.look}
                        dead={!p.lives}
                        bare
                    />
                    <span className="n">{p.id === me ? "You" : p.name}</span>
                    <Lives p={p} />
                    {!p.connected ? (
                        <em>away</em>
                    ) : v.phase === "lobby" ? (
                        <em>{p.ready ? "ready" : "…"}</em>
                    ) : v.turn === p.id ? (
                        <em>now</em>
                    ) : p.id === next ? (
                        <em>next</em>
                    ) : null}
                </li>
            ))}
        </ol>
    );
}
function Lives({ p }: { p: Player }) {
    return (
        <svg
            viewBox="0 0 80 17"
            role="img"
            aria-label={p.lives ? `${p.lives} ${p.lives === 1 ? "life" : "lives"}` : "dead"}>
            {Array.from({ length: START_LIVES }, (_, i) => (
                <path
                    key={i}
                    d={flame}
                    transform={`translate(${i * 13 + (i > 2 ? 3 : 0)} .5)`}
                    className={i < p.lives ? "on" : "off"}
                />
            ))}
        </svg>
    );
}

/** The time you have left, as a fuse along the top of the cooker. */
function Fuse({ d, on }: { d: Director; on: boolean }) {
    const end = useCell(d.deadline),
        now = useNow(500, on && end !== null);
    if (!on || end === null) return null;
    const left = Math.max(0, end - now);
    return (
        <div
            className={`da-fuse ${left < 10_000 ? "short" : ""}`}
            role="timer"
            aria-label={`${Math.ceil(left / 1000)} seconds left`}>
            <i style={{ transform: `scaleX(${Math.min(1, left / 45_000)})` }} />
            {left < 15_000 && <b>{Math.ceil(left / 1000)}</b>}
        </div>
    );
}

interface DialProps {
    v: View;
    mine: boolean;
    picking: boolean;
    hints: boolean;
    why: string;
    meReady: boolean;
    deadMe: boolean;
    setAim(id: string | null): void;
    roll(t?: Throw): void;
    owe(): void;
    choose(id: string): void;
    ready(): void;
}
/**
 * One knob, two gestures. The middle is a push button: push or flick it to throw.
 * The rim turns: take it all the way back to 0 and you owe-drahn.
 */
function Dial({
    v,
    mine,
    picking,
    hints,
    why,
    meReady,
    deadMe,
    setAim,
    roll,
    owe,
    choose,
    ready
}: DialProps) {
    const box = useRef<HTMLDivElement>(null),
        grab = useRef<{ last: number; by: number; notch: number } | null>(null),
        push = useRef<{ x: number; y: number; t: number; aim: string | null; moved: boolean } | null>(
            null
        );
    const [by, setBy] = useState<number | null>(null);
    const [held, setHeld] = useState(false);
    const [rattle, setRattle] = useState(false);
    const over = v.phase === "over",
        lobby = v.phase === "lobby",
        free = !lobby && !over;
    // Give the knob back once the table has answered.
    const settled = `${v.total}${v.turn}${v.choosing}`;
    useLayoutEffect(() => setBy(null), [settled]);

    const pointer = (e: RPointer) => {
        const r = box.current!.getBoundingClientRect();
        return (
            (Math.atan2(e.clientX - r.left - r.width / 2, r.top + r.height / 2 - e.clientY) * 180) /
            Math.PI
        );
    };
    const home = angle(v.total),
        canTurn = mine && !picking && !why;
    const commit = () => {
        owe();
        // The table normally answers within a beat. If it refuses, the knob springs back.
        setTimeout(() => setBy(null), 1500);
    };
    const rim = {
        onPointerDown(e: RPointer) {
            if (!mine || picking) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            grab.current = { last: pointer(e), by: 0, notch: v.total };
            setBy(0);
        },
        onPointerMove(e: RPointer) {
            const g = grab.current;
            if (!g) return;
            const a = pointer(e);
            g.by += ((a - g.last + 540) % 360) - 180;
            g.last = a;
            g.by = Math.min(0, Math.max(A0 - home, g.by));
            // A locked knob gives a little and pushes back.
            setBy(canTurn ? g.by : -10 * (1 - Math.exp(g.by / 40)));
            const n = Math.round((home + g.by - A0) / STEP);
            if (canTurn && n !== g.notch) buzz(7);
            g.notch = n;
            if (canTurn && home + g.by <= A0 + 2) {
                grab.current = null;
                commit();
            }
        },
        onPointerUp() {
            const g = grab.current;
            if (!g) return;
            grab.current = null;
            // Most of the way is a yes.
            if (canTurn && home + g.by < A0 + v.total * STEP * 0.3) {
                setBy(A0 - home);
                return commit();
            }
            setBy(null);
            if (!canTurn && g.by < -12) {
                owe();
                setRattle(true);
                setTimeout(() => setRattle(false), 320);
            }
        },
        onPointerCancel() {
            grab.current = null;
            setBy(null);
        }
    };
    const middle = {
        onPointerDown(e: RPointer) {
            if (!mine) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            push.current = {
                x: e.clientX,
                y: e.clientY,
                t: performance.now(),
                aim: null,
                moved: false
            };
            setHeld(true);
            buzz(8);
        },
        onPointerMove(e: RPointer) {
            const p = push.current;
            if (!p) return;
            p.moved ||= Math.hypot(e.clientX - p.x, e.clientY - p.y) > 24;
            if (!picking) return;
            const el = document
                .elementFromPoint(e.clientX, e.clientY)
                ?.closest<HTMLElement>('[data-act="choose"]');
            const id = el?.dataset["id"] ?? null;
            if (id !== p.aim) {
                p.aim = id;
                setAim(id);
                buzz(6);
            }
        },
        onPointerUp(e: RPointer) {
            const p = push.current;
            push.current = null;
            setHeld(false);
            setAim(null);
            if (!p?.moved) return; // a plain push is the click
            if (p.aim) return choose(p.aim);
            const dx = e.clientX - p.x,
                dy = p.y - e.clientY,
                speed = Math.hypot(dx, dy) / Math.max(30, performance.now() - p.t);
            // Dragging back down is how you change your mind.
            if (dy > 20)
                roll({
                    angle: Math.atan2(dx, dy),
                    power: Math.min(1, 0.25 + speed / 2),
                    spin: Math.max(-1, Math.min(1, dx / 90))
                });
        },
        onPointerCancel() {
            push.current = null;
            setHeld(false);
            setAim(null);
        }
    };
    const click = () => {
        if (lobby) ready();
        else if (!push.current) roll();
    };
    // Pointer flicks are handled above; the browser still sends a click after them.
    const flicked = useRef(0);
    const deadly = killers(v.total);
    const lamps = free && !picking && hints ? [1, 2, 3, 4, 5, 6] : [];
    const covered = new Set(lamps.map(k => v.total + (k === 3 ? 0 : k)));
    const turned = by !== null && canTurn;
    const label = turned
        ? "down…"
        : lobby
          ? meReady
              ? "in"
              : "ready?"
          : over
            ? ""
            : deadMe
              ? "watch"
              : picking
                ? "roll it"
                : "roll";
    const oweOpen = mine && !picking && !why;
    return (
        <>
            <div
                ref={box}
                className={`da-dial ${mine || lobby ? "live" : "idle"} ${rattle ? "rattle" : ""}`}>
                <svg
                    viewBox="-148 -148 296 296"
                    aria-hidden="true">
                    <path
                        d={arc(128, angle(LIMIT + 0.55), angle(MAX) + 8)}
                        className="redline"
                    />
                    <path
                        d={arc(108, angle(OWE_MIN), angle(LIMIT))}
                        className="owezone"
                    />
                    {Array.from({ length: LIMIT + 1 }, (_, n) => (
                        <path
                            key={n}
                            d={`M${at(103, angle(n)).join(" ")}L${at(n % 5 ? 110 : 114, angle(n)).join(
                                " "
                            )}`}
                            className={`tick ${n % 5 ? "" : "big"}`}
                        />
                    ))}
                    {[0, 5, 10, 15].map(
                        n =>
                            !covered.has(n) && (
                                <text
                                    key={n}
                                    x={at(129, angle(n))[0]}
                                    y={at(129, angle(n))[1]}
                                    className="num">
                                    {n}
                                </text>
                            )
                    )}
                    {lamps.map(k => {
                        const [x, y] = at(128, angle(v.total + (k === 3 ? 0 : k)));
                        return (
                            <g
                                key={k}
                                className={`lamp ${
                                    k === 3 ? "free" : v.total + k > LIMIT ? "kills" : "safe"
                                }`}
                                transform={`translate(${x} ${y})`}>
                                <circle r="12.5" />
                                <text>{k}</text>
                            </g>
                        );
                    })}
                    <g className="shake">
                        <g
                            className={`knob ${by === null ? "" : "held"}`}
                            style={{ transform: `rotate(${home + (by ?? 0)}deg)` }}
                            {...rim}>
                            <path
                                d={GRIP}
                                className="body"
                            />
                            <circle
                                r="82"
                                className="skirt"
                            />
                            <path
                                d="M0-93V-68"
                                className="mark"
                            />
                        </g>
                    </g>
                </svg>
                <button
                    className={`da-push ${held ? "down" : ""}`}
                    data-act={lobby ? "ready" : "roll"}
                    disabled={!lobby && !mine}
                    aria-pressed={lobby ? meReady : undefined}
                    aria-label={
                        lobby
                            ? "Ready"
                            : `Roll. The count is ${v.total}.${
                                  hints && deadly.length ? ` ${list(deadly)} would kill you.` : ""
                              }`
                    }
                    {...middle}
                    onPointerUp={e => {
                        if (push.current?.moved) flicked.current = e.timeStamp;
                        middle.onPointerUp(e);
                    }}
                    onClick={e => {
                        if (e.detail === 0 || e.timeStamp - flicked.current > 80) click();
                    }}>
                    {!lobby && (
                        <b>{turned ? Math.max(0, Math.round((home + by - A0) / STEP)) : v.total}</b>
                    )}
                    <span>{label}</span>
                </button>
            </div>
            <button
                className="da-owe"
                data-act="owe"
                disabled={!oweOpen}
                hidden={!free}
                onClick={owe}>
                <svg
                    viewBox="0 0 24 24"
                    aria-hidden="true">
                    <path
                        d="M5 9a8 8 0 1 1-1 6M4 3v7h7"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                    />
                </svg>
                {oweOpen ? (
                    <span>
                        owe drahn <small>costs a life</small>
                    </span>
                ) : (
                    <span>{why || "owe drahn"}</span>
                )}
            </button>
        </>
    );
}
/** 20 soft lobes, like the knob on every cooker since 1962. */
const GRIP = (() => {
    const p: string[] = [];
    for (let i = 0; i <= 120; i++) {
        const a = (i / 120) * 360,
            r = 95 + Math.cos((a / 18) * Math.PI) * 2.6;
        p.push(
            at(r, a)
                .map(n => n.toFixed(1))
                .join(" ")
        );
    }
    return `M${p.join("L")}Z`;
})();
