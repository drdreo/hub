import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import { Cell, useCell } from "../../src/cell.ts";
import { canOwe, LIMIT, OWE_MIN, type GameEvent, type Player } from "../../src/game/engine.ts";
import { runLab } from "../../src/labs/lab.ts";
import type { Act, Ctx, View } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import type { Director } from "../../src/stage/director.ts";
import { barflies } from "./barflies.ts";
import { Local, type Bet, type TableExtras } from "./extras.ts";
import { Face, lookColour } from "./faces.tsx";
import { flings, SAY, THINGS, type Thing } from "./flings.ts";
import { frame } from "./frame.ts";
import { recap, type Recap, type Who } from "./recap.ts";
import { buzz, calm, fonts, list, memory, UPRIGHT, useMedia } from "./shared.tsx";
import "./zuaschaun.css";

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

/** What this screen knows beyond the table: the last line of news, the paper, and money just won or lost. */
export interface Desk {
    news: Cell<string>;
    paper: Cell<Recap | null>;
    stamp: Cell<{ n: number; why: string; key: number } | null>;
    tags: Map<string, HTMLElement>;
    /** Where the controls begin: nothing on the table may hide below or behind them. */
    floor: number;
    right: number;
    rematch: boolean;
}

export const newDesk = (): Desk => ({
    news: new Cell(""),
    paper: new Cell<Recap | null>(null),
    stamp: new Cell<{ n: number; why: string; key: number } | null>(null),
    tags: new Map(),
    floor: 1e4,
    right: 1e4,
    rematch: false
});
/** Keeps the name tags over their seats. */
export const nameTags = (desk: Desk, flying: ReturnType<typeof flings>, height = 2.1): Act => ({
    name: "tags",
    update(_dt, _t, ctx) {
        const W = Math.min(ctx.stage.el.clientWidth, desk.right);
        for (const [id, el] of desk.tags) {
            const p = flying.point(id, ctx, height),
                half = el.offsetWidth / 2 + 6;
            el.style.transform = `translate(${Math.min(W - half, Math.max(half, p.x))}px,${Math.max(
                el.offsetHeight + 8,
                p.y
            )}px) translate(-50%,-100%)`;
        }
    }
});

export function start() {
    fonts(
        "Sofia+Sans+Extra+Condensed:wght@700;900",
        "UnifrakturCook:wght@700",
        "Literata:opsz,wght@7..72,500;7..72,700"
    );
    const x = new Local(),
        air = document.createElement("div");
    air.className = "zs-air";
    const desk = newDesk();
    const flying = flings(air, () => desk.floor - 24);
    const tags = nameTags(desk, flying);
    // eslint-disable-next-line prefer-const
    let lab: ReturnType<typeof runLab>;
    lab = runLab({
        extra: [frame(), x.act, flying, tags, reporter(desk, x), barflies(x, () => lab)],
        hud: (d, el) => {
            const ui = el.appendChild(document.createElement("div"));
            el.append(air);
            const top = el.appendChild(document.createElement("div"));
            createRoot(ui).render(
                <Table
                    d={d}
                    x={x}
                    desk={desk}
                />
            );
            createRoot(top).render(
                <Front
                    d={d}
                    x={x}
                    desk={desk}
                />
            );
        }
    });
    x.bind(lab);
    // "You survives" reads badly in print, so the paper needs a name.
    const me = lab.room.room.state.players[0];
    if (me) me.name = memory.get("name") ?? "Gustl";
    Object.assign(lab, { x, desk });
}

/** Writes everything down, and has the front page ready when the last one falls. */
export function reporter(desk: Desk, x: TableExtras): Act {
    let log: GameEvent[] = [],
        heckles: Record<string, number> = {},
        stamps = 0;
    const people = new Map<string, Who>(),
        paid = new Set<string>();
    const name = (id: string) => people.get(id)?.name ?? "Somebody";
    const meet = (v: View) => {
        for (const p of v.players) people.set(p.id, { id: p.id, name: p.name, look: p.look });
    };
    const note = (e: GameEvent, line?: string) => {
        log.push(e);
        if (line) desk.news.value = line;
    };
    const rematch = (ctx: Ctx) => {
        if (!desk.rematch) return;
        desk.rematch = false;
        ctx.send({ t: "ready", ready: true });
    };
    return {
        name: "reporter",
        // The show jumped: what was settled on the way is no news any more, but a wish still counts.
        sync: (v, ctx) => {
            meet(v);
            paid.clear();
            for (const b of x.bets.value) if (b.status === "won" || b.status === "lost") paid.add(b.id);
            if (v.phase === "lobby") rematch(ctx);
        },
        signal: from => {
            heckles[from] = (heckles[from] ?? 0) + 1;
        },
        on: {
            joined: (e, ctx) => {
                meet(ctx.view());
                desk.news.value = `${name(e.id)} sat down.`;
            },
            left: e => note(e, `${e.name} left.`),
            started: (e, ctx) => {
                meet(ctx.view());
                log = [];
                heckles = {};
                desk.paper.value = null;
                note(e, `Round ${e.round}. ${name(e.first)} starts.`);
            },
            turn: e => note(e),
            settled: e =>
                note(
                    e,
                    e.bust
                        ? `${name(e.id)} rolled a ${e.die} at ${e.before}.`
                        : e.counted
                          ? `${name(e.id)} rolled a ${e.die}. That makes ${e.total}.`
                          : `${name(e.id)} rolled a 3. Free.`
                ),
            owed: e => note(e, `${name(e.id)} turned ${e.from} down to 0.`),
            chose: e => note(e, `${name(e.id)} hands it to ${name(e.target)}.`),
            died: (e, ctx) => {
                note(
                    e,
                    `${name(e.id)} is dead${e.livesLost > 1 ? `, with ${e.livesLost} lives left` : ""}.`
                );
                const me = ctx.me();
                for (const b of x.bets.value) {
                    if ((b.status !== "won" && b.status !== "lost") || paid.has(b.id)) continue;
                    paid.add(b.id);
                    if (b.from !== me && b.to !== me) continue;
                    const won = (b.status === "won") === (b.from === me);
                    desk.stamp.value = {
                        n: won ? b.amount : -b.amount,
                        why: won
                            ? `You outlived ${name(e.id)}`
                            : `${name(b.from === me ? b.to : b.from)} outlived you`,
                        key: ++stamps
                    };
                }
            },
            over: (e, ctx) => {
                note(e, `${name(e.winner)} is the last one standing.`);
                void ctx.clock.wait(1200).then(() => {
                    // The next round is on, or we left.
                    if (ctx.view().phase === "playing" || !ctx.view().players.length) return;
                    // Whoever came later has not seen the start.
                    desk.paper.value = { ...recap(log, people, heckles), round: ctx.view().round };
                });
            },
            reset: (_e, ctx) => {
                desk.news.value = "New round. Who's in?";
                rematch(ctx);
            }
        }
    };
}

interface Props {
    d: Director;
    x: TableExtras;
    desk: Desk;
    /** Another screen handles the lobby. */ noLobby?: boolean;
    /** On a phone, keep only the big buttons in reach and pull the rest up when asked. */ pullUp?: boolean;
}
type Tab = "say" | "bet" | "tally";
export function Table({ d, x, desk, noLobby, pullUp }: Props) {
    const v = useCell(d.view),
        me = useCell(d.me) ?? "",
        error = useCell(d.error),
        news = useCell(desk.news),
        bets = useCell(x.bets),
        chips = useCell(x.chips),
        stake = useCell(x.stake),
        reading = useCell(desk.paper) !== null;
    const [tab, setTab] = useState<Tab>("say"),
        [pinned, setPinned] = useState<string | null>(null),
        [hoarse, setHoarse] = useState(false),
        [open, setOpen] = useState(false),
        upright = useMedia(UPRIGHT),
        panel = useRef<HTMLElement>(null);
    useLayoutEffect(() => {
        const el = panel.current!,
            fit = () => {
                const r = el.getBoundingClientRect();
                const wide = r.left > 20;
                desk.floor = wide ? innerHeight - 16 : r.top - 10;
                desk.right = wide ? r.left - 4 : innerWidth;
            };
        const ro = new ResizeObserver(fit);
        ro.observe(el);
        ro.observe(document.body);
        addEventListener("resize", fit);
        fit();
        return () => {
            ro.disconnect();
            removeEventListener("resize", fit);
        };
    }, [desk]);
    const I = v.players.find(p => p.id === me),
        name = (id: string) =>
            id === me ? "you" : (v.players.find(p => p.id === id)?.name ?? "somebody"),
        others = v.players.filter(p => p.id !== me),
        playing = v.phase === "playing",
        dead = playing && !!I && !I.lives,
        /** Came in the middle of a round: no seat yet. */ watching = playing && !I,
        mine = playing && v.turn === me && !v.busy,
        picking = playing && v.turn === me && v.choosing,
        sheet = !!pullUp && upright,
        shown = !sheet || open || picking;
    // Your turn: whatever was pulled up gets out of the way.
    useEffect(() => {
        if (mine) setOpen(false);
    }, [mine]);
    const target =
        others.find(p => p.id === pinned) ??
        others.find(p => p.id === v.turn) ??
        others.find(p => p.lives) ??
        others[0];
    const send = (kind: "say" | "toss", k: string) => {
        if (hoarse || !target || !I) return;
        buzz(10);
        d.send({ t: "signal", kind, data: { k, to: target.id } });
        setHoarse(true);
        // Get out of the way, or you miss it land.
        setOpen(false);
        setTimeout(() => setHoarse(false), 700);
    };
    const kills = [1, 2, 4, 5, 6].filter(n => v.total + n > LIMIT);
    const asked = noLobby ? undefined : bets.find(b => b.to === me && b.status === "open");
    const words = dead
        ? ["kumm", "trau", "nix", "geh", "oida", "baba"]
        : ["trau", "owe", "geh", "nix", "oida", "baba"];
    return (
        <div
            className={`zs ${sheet ? "pull" : ""}`}
            inert={reading}>
            <div
                className="zs-count"
                role="img"
                aria-label={`The count is ${v.total} of ${LIMIT}`}>
                <b>{v.total}</b>
                <span>of {LIMIT}</span>
            </div>
            {others.map(p => (
                <Tag
                    key={p.id}
                    {...{ p, v, desk }}
                    aimed={shown && tab === "say" && target?.id === p.id}
                    onAim={() => {
                        if (!sheet) return setPinned(o => (o === p.id ? null : p.id));
                        if (picking) {
                            if (mine && p.lives) d.send({ t: "choose", target: p.id });
                            return;
                        }
                        setPinned(p.id);
                        setTab("say");
                        setOpen(true);
                    }}
                />
            ))}
            {sheet && open && (
                <div
                    className="zs-away"
                    onPointerDown={() => setOpen(false)}
                />
            )}
            <section
                className="zs-panel"
                ref={panel}
                aria-label="Controls">
                {asked && (
                    <div
                        className="zs-asked"
                        role="alertdialog"
                        aria-label="A bet for you">
                        <p>
                            <b>{name(asked.from)}</b> bets {asked.amount} on living longer than you.
                        </p>
                        <button onClick={() => x.answer(asked.id, false)}>Na</button>
                        <button
                            className="yes"
                            onClick={() => x.answer(asked.id, true)}>
                            Passt
                        </button>
                    </div>
                )}
                <div className="zs-news">
                    <p
                        className={error ? "bad" : ""}
                        role="status">
                        {error ?? news}
                    </p>
                    {I && (
                        <span
                            role="img"
                            aria-label={`You: ${livesLeft(I.lives)}`}>
                            You <LifeDie lives={I.lives} />
                        </span>
                    )}
                </div>
                <div
                    className="zs-tabs"
                    role="tablist">
                    {(
                        [
                            ["say", "Heckle"],
                            ["bet", v.phase === "lobby" ? "Bet" : "Bets"],
                            ["tally", signed(chips[me] ?? 0)]
                        ] as const
                    ).map(([id, label]) => (
                        <button
                            key={id}
                            role="tab"
                            id={`zs-tab-${id}`}
                            aria-controls="zs-body"
                            aria-selected={shown && tab === id}
                            aria-label={
                                id === "tally" ? `Your chips: ${label}. Open the table.` : undefined
                            }
                            onClick={() => {
                                setOpen(o => !(o && tab === id));
                                setTab(id);
                            }}>
                            {id === "tally" && <Chip />}
                            {label}
                        </button>
                    ))}
                </div>
                <div
                    className="zs-body"
                    id="zs-body"
                    hidden={!shown}
                    role="tabpanel"
                    aria-labelledby={`zs-tab-${tab}`}>
                    {picking ? (
                        <div className="zs-victims">
                            <h2>Who has to go next?</h2>
                            <div>
                                {others
                                    .filter(p => p.lives)
                                    .map(p => (
                                        <button
                                            key={p.id}
                                            data-act="choose"
                                            disabled={!mine}
                                            style={{ "--look": lookColour(p.look) } as CSSProperties}
                                            onClick={() => d.send({ t: "choose", target: p.id })}>
                                            <Face
                                                look={p.look}
                                                bare
                                            />
                                            {p.name}
                                        </button>
                                    ))}
                            </div>
                        </div>
                    ) : tab === "say" ? (
                        <div className={`zs-say ${hoarse || !I ? "hoarse" : ""}`}>
                            <h2>
                                At {target?.name ?? "nobody"}
                                <small>
                                    {pinned ? "tap the tag to let go" : "tap a name tag to aim"}
                                </small>
                            </h2>
                            {(Object.keys(THINGS) as Thing[]).map(k => (
                                <button
                                    key={k}
                                    className="thing"
                                    aria-label={`Throw a ${THINGS[k].name}`}
                                    onClick={() => send("toss", k)}
                                    dangerouslySetInnerHTML={{ __html: THINGS[k].air }}
                                />
                            ))}
                            {words.map(k => (
                                <button
                                    key={k}
                                    onClick={() => send("say", k)}>
                                    <b>{SAY[k]![0]}</b>
                                    <small>{SAY[k]![1]}</small>
                                </button>
                            ))}
                        </div>
                    ) : tab === "bet" ? (
                        <Slip {...{ v, me, x, bets, name }} />
                    ) : (
                        <Tally {...{ v, me, chips, stake }} />
                    )}
                </div>
                <div className="zs-act">
                    {v.phase === "lobby" && noLobby ? (
                        <p>Who's in?</p>
                    ) : v.phase === "lobby" ? (
                        <button
                            className="roll"
                            data-act="ready"
                            aria-pressed={!!I?.ready}
                            onClick={() => d.send({ t: "ready", ready: !I?.ready })}>
                            {I?.ready ? "Waiting for the others" : "Ready"}
                            <small>{stake} chips each, winner takes the lot</small>
                        </button>
                    ) : v.phase === "over" ? (
                        <p>The presses are running.</p>
                    ) : watching ? (
                        <p>
                            You're watching.
                            <small>There's a seat for you as soon as this round is over.</small>
                        </p>
                    ) : dead ? (
                        <p>
                            You're dead. Best seat in the house.
                            <small>Heckle the living, and see whose bets hold.</small>
                        </p>
                    ) : (
                        <>
                            <button
                                className="roll"
                                data-act="roll"
                                disabled={!mine}
                                onClick={() => d.send({ t: "roll" })}>
                                {v.turn === me ? "Roll" : `${name(v.turn ?? "")}'s turn`}
                                <small>
                                    {v.turn !== me
                                        ? "yours soon enough"
                                        : kills.length
                                          ? `${list(kills)} ${kills.length > 1 ? "kill" : "kills"}`
                                          : "nothing kills yet"}
                                </small>
                            </button>
                            <button
                                className="owe"
                                data-act="owe"
                                disabled={!mine || !canOwe(v, me)}
                                onClick={() => d.send({ t: "owe" })}>
                                Owe drahn
                                <small>
                                    {I?.lives === 1
                                        ? "last life, not for sale"
                                        : v.total < OWE_MIN
                                          ? `from ${OWE_MIN} up`
                                          : I && (
                                                <span
                                                    className="zs-down"
                                                    role="img"
                                                    aria-label={`Turns your die from ${I.lives} to ${I.lives - 1}`}>
                                                    <LifeDie lives={I.lives} />
                                                    &rarr;
                                                    <LifeDie lives={I.lives - 1} />
                                                </span>
                                            )}
                                </small>
                            </button>
                        </>
                    )}
                </div>
            </section>
        </div>
    );
}

const Chip = () => (
    <svg
        viewBox="0 0 24 24"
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
const DieFace = ({ n, className }: { n: number; className: string }) => (
    <svg
        viewBox="0 0 24 24"
        className={`${className} n${n}`}>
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
            aria-hidden="true"
            className={`zs-die ${turn.from > turn.to ? "down" : ""}`}>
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
const livesLeft = (n: number) => (n ? `${n} ${n > 1 ? "lives" : "life"}` : "dead");

interface TagProps {
    p: Player;
    v: View;
    desk: Desk;
    aimed: boolean;
    onAim(): void;
}
/** A name over a seat. Tapping it aims your next remark there. */
function Tag({ p, v, desk, aimed, onAim }: TagProps) {
    return (
        <button
            ref={el => {
                if (el) desk.tags.set(p.id, el);
                else desk.tags.delete(p.id);
            }}
            className={`zs-tag ${v.turn === p.id ? "turn" : ""} ${p.lives ? "" : "dead"} ${
                aimed ? "aimed" : ""
            } ${p.connected ? "" : "away"}`}
            aria-label={`${p.name}, ${livesLeft(p.lives)}${p.connected ? "" : ", lost the connection"}${
                v.turn === p.id ? ", rolling now" : ""
            }. Aim here.`}
            aria-pressed={aimed}
            onClick={onAim}>
            <span>{p.name}</span>
            <LifeDie lives={p.lives} />
        </button>
    );
}

interface SlipProps {
    v: View;
    me: string;
    x: TableExtras;
    bets: Bet[];
    name(id: string): string;
    /** Already picked. */ against?: string | null;
}
/** Two players bet on themselves: whoever survives longer gets the money. Once the round runs you can only watch. */
export function Slip({ v, me, x, bets, name, against = null }: SlipProps) {
    const watch = v.phase !== "lobby" || !v.players.some(p => p.id === me);
    const [on, setOn] = useState<string | null>(against),
        [amount, setAmount] = useState(5);
    const live = (b: Bet) => b.status === "open" || b.status === "on",
        taken = (id: string) =>
            bets.some(b => live(b) && [b.from, b.to].includes(id) && [b.from, b.to].includes(me)),
        field = v.players.filter(p => p.lives && p.id !== me),
        asking = bets.find(b => b.from === me && b.status === "open"),
        who = field.find(p => p.id === on && !taken(p.id));
    // My own bets first, then everybody else's.
    const own = (b: Bet) => b.from === me || b.to === me,
        rows = [
            ...bets.filter(b => own(b)).reverse(),
            ...bets.filter(b => !own(b) && b.status !== "open" && b.status !== "declined").reverse()
        ].slice(0, watch ? 4 : 2);
    const seat = (id: string) => v.players.find(p => p.id === id);
    return (
        <div className={`zs-slip ${watch ? "watch" : ""}`}>
            <h2>
                {watch ? "Who lives longer?" : "You or them?"}
                <small>
                    {watch ? "bets are made before the round" : "whoever lives longer gets it"}
                </small>
            </h2>
            {!watch && (
                <>
                    <div
                        className="field"
                        role="radiogroup"
                        aria-label="Bet against">
                        {field.map(p => (
                            <button
                                key={p.id}
                                role="radio"
                                aria-checked={who?.id === p.id}
                                aria-label={p.name}
                                disabled={taken(p.id)}
                                style={{ "--look": lookColour(p.look) } as CSSProperties}
                                onClick={() => setOn(p.id)}>
                                <Face
                                    look={p.look}
                                    bare
                                />
                            </button>
                        ))}
                    </div>
                    <div className="put">
                        {[1, 5, 10].map(n => (
                            <button
                                key={n}
                                aria-pressed={amount === n}
                                aria-label={`${n} chips`}
                                onClick={() => setAmount(n)}>
                                {n}
                            </button>
                        ))}
                        {asking ? (
                            <button
                                className="go"
                                onClick={() => x.cancel(asking.id)}>
                                Take it back
                            </button>
                        ) : (
                            <button
                                className="go"
                                disabled={!who}
                                onClick={() => {
                                    buzz(14);
                                    x.propose(who!.id, amount);
                                    setOn(null);
                                }}>
                                {who ? `Outlive ${who.name}` : "Pick a face"}
                            </button>
                        )}
                    </div>
                </>
            )}
            <ul>
                {rows.length ? (
                    rows.map(b => {
                        const out = b.status === "won" ? b.to : b.status === "lost" ? b.from : null,
                            side = (id: string) => (
                                <span className={out === id ? "out" : out ? "won" : ""}>
                                    <Face look={seat(id)?.look ?? 0} />
                                    {id === me ? "You" : name(id)}
                                </span>
                            );
                        const how = {
                            open: "asked",
                            on: "running",
                            declined: "chickened out",
                            won: `${b.from === me ? "you" : name(b.from)} got it`,
                            lost: `${b.to === me ? "you" : name(b.to)} got it`,
                            void: "off"
                        }[b.status];
                        return (
                            <li
                                key={b.id}
                                className={b.status}>
                                {side(b.from)}
                                <b aria-label={`${b.amount} chips against`}>{b.amount}</b>
                                {side(b.to)}
                                <small>{how}</small>
                            </li>
                        );
                    })
                ) : (
                    <li className="none">
                        {watch
                            ? "No bets running. Cowards, all of them."
                            : "No bets yet. Chips only, pride extra."}
                    </li>
                )}
            </ul>
        </div>
    );
}

function Tally({
    v,
    me,
    chips,
    stake
}: {
    v: View;
    me: string;
    chips: Record<string, number>;
    stake: number;
}) {
    const rows = [...v.players].sort(
        (a, b) => (chips[b.id] ?? 0) - (chips[a.id] ?? 0) || b.wins - a.wins
    );
    return (
        <div className="zs-tally">
            <h2>
                The table so far
                <small>
                    {v.round ? `round ${v.round}` : "nothing played yet"}, {stake} each
                </small>
            </h2>
            <ol className={rows.length > 4 ? "two" : ""}>
                {rows.map(p => (
                    <li
                        key={p.id}
                        className={p.id === me ? "me" : ""}>
                        <span>{p.name}</span>
                        <small>
                            {p.wins} {p.wins === 1 ? "win" : "wins"}
                        </small>
                        <b>{signed(chips[p.id] ?? 0)}</b>
                    </li>
                ))}
            </ol>
        </div>
    );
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
    const rows = [...v.players].sort((a, b) => (chips[b.id] ?? 0) - (chips[a.id] ?? 0));
    const again = () => {
        desk.paper.value = null;
        if (d.view.value.phase === "lobby") d.send({ t: "ready", ready: true });
        else desk.rematch = true;
    };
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
                    onKeyDown={e => e.key === "Escape" && (desk.paper.value = null)}>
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
                                <figure
                                    style={
                                        { "--look": lookColour(paper.winner.look) } as CSSProperties
                                    }>
                                    <Face
                                        look={paper.winner.look}
                                        bare
                                    />
                                </figure>
                                <p>{paper.deck}</p>
                            </div>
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
                                        {paper.dead.map(o => (
                                            <li key={o.who.id}>
                                                <b>† {o.who.name}</b> {o.line}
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
                            <button
                                className="go"
                                onClick={again}>
                                Revanche!
                                <small>same people, same mistakes</small>
                            </button>
                            <button onClick={() => (desk.paper.value = null)}>Fold it</button>
                        </footer>
                    </div>
                </div>
            )}
        </div>
    );
}
