import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { useCell } from "../../src/cell.ts";
import { MAX_PLAYERS, type Player } from "../../src/game/engine.ts";
import { baseHud } from "../../src/hud/base.tsx";
import { runLab } from "../../src/labs/lab.ts";
import { hasSeat } from "../../src/net/client.ts";
import type { Act } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import type { Director } from "../../src/stage/director.ts";
import { Local, STAKES, type TableExtras } from "./extras.ts";
import { Face, FACE_NAMES, lookColour } from "./faces.tsx";
import { qr } from "./qr.ts";
import { Slip } from "./zuaschaun.tsx";
import { buzz, calm, fonts, memory, pick, query } from "./shared.tsx";
import { complete, newWord, readWord, slug } from "./words.ts";
import "./zuwabitten.css";

const NAMES = "Gustl Traudl Hansi Zenzi Ferdl Loisl Pepi Wastl Hilde Seppi".split(" ");
const FRIENDS = ["Kathi", "Flo", "Steff", "Jakob", "Lena"];
const STAKE_WORDS = [
    "for the honour",
    "timid",
    "careful",
    "a decent round",
    "somebody's confident",
    "somebody's drunk",
    "somebody's lying"
];

/** The people who would really be on their own phones. */
export class FakeFriends {
    private timers: ReturnType<typeof setTimeout>[] = [];
    constructor(private lab: ReturnType<typeof runLab>) {}
    private get room() {
        return this.lab.room.room;
    }
    later(ms: number, fn: () => void) {
        this.timers.push(setTimeout(fn, ms));
    }
    sit(name = FRIENDS.find(n => !this.room.state.players.some(p => p.name === n))) {
        if (!name || this.room.state.phase !== "lobby" || this.room.state.players.length >= MAX_PLAYERS)
            return;
        const id = `friend-${name}`;
        // Not room.connect(): a local table sends every welcome to this screen, and we would become the friend.
        this.room["act"]({ type: "join", id, name });
        // Once seated, the bot brain plays for them. They still ready up by hand.
        const p = this.room.state.players.find(x => x.id === id);
        if (p) p.bot = true;
    }
    kick(id: string) {
        this.room.message(id, { t: "leave" });
    }
    ready() {
        for (const p of this.room.state.players)
            if (p.id !== "me" && !p.ready) this.room.message(p.id, { t: "ready", ready: true });
    }
    /** Three friends scan the code, sit down, and get impatient. */
    arrive(from = 0) {
        [1500, 2700, 4300].slice(from).forEach(ms => this.later(ms, () => this.sit()));
        [5200, 6000, 7400].forEach((ms, i) =>
            this.later(ms, () => {
                const p = this.room.state.players.filter(x => x.id.startsWith("friend-"))[i];
                if (p && !p.ready) this.room.message(p.id, { t: "ready", ready: true });
            })
        );
    }
    stop() {
        this.timers.forEach(clearTimeout);
        this.timers = [];
    }
}

/** The lobby is a tablecloth. When the round starts it is pulled off the table, and afterwards it is laid again. */
export function tablecloth() {
    const c = {
        el: null as HTMLElement | null,
        /** When this player sat down. */ opened: 0,
        syncs: 0
    };
    const act: Act = {
        name: "cloth",
        sync(v, ctx) {
            const el = c.el,
                { stage } = ctx;
            if (!el) return;
            const lobby = v.phase === "lobby",
                my = ++c.syncs;
            // Somebody came back in the middle of a round: the cloth stays until the place behind it is built.
            void Promise.resolve(lobby ? undefined : ctx.shared.house?.ready()).then(() => {
                if (my !== c.syncs) return;
                el.style.visibility = lobby ? "" : "hidden";
                stage.covered = lobby;
                if (lobby) el.style.transform = el.style.opacity = "";
            });
        },
        on: {
            async started(_e, ctx) {
                const el = c.el;
                if (!el) return;
                await Promise.race([ctx.shared.house?.ready(), ctx.clock.wait(4000)]);
                c.syncs++;
                ctx.stage.covered = false;
                if (calm()) {
                    await ctx.clock.tween(300, k => (el.style.opacity = String(1 - k)));
                } else {
                    // The old tablecloth trick: a breath, then one hard pull.
                    await ctx.clock.wait(420);
                    await ctx.clock.tween(
                        180,
                        k => (el.style.transform = `translateY(${-14 * k}px)`),
                        ease.out
                    );
                    await ctx.clock.tween(
                        560,
                        k =>
                            (el.style.transform = `translateY(calc(${-14 * (1 - k)}px + ${
                                k * 108
                            }%)) skewY(${Math.sin(k * Math.PI) * 4}deg)`),
                        ease.in
                    );
                }
                el.style.visibility = "hidden";
            },
            rolled() {
                if (!c.opened) return;
                document.dispatchEvent(
                    new CustomEvent("firstthrow", { detail: Date.now() - c.opened })
                );
                c.opened = 0;
            },
            async reset(_e, ctx) {
                const el = c.el;
                if (!el) return;
                el.style.visibility = "";
                el.style.opacity = "";
                if (!calm())
                    await ctx.clock.tween(
                        520,
                        k => (el.style.transform = `translateY(${-105 * (1 - k)}%)`),
                        ease.out
                    );
                el.style.transform = "";
                if (ctx.view().phase === "lobby") ctx.stage.covered = true;
            }
        }
    };
    return Object.assign(c, { act });
}

export function start() {
    fonts("Grenze+Gotisch:wght@500;700;900", "Grenze:ital,wght@0,500;0,700;1,500");
    if (!query.has("bots")) {
        query.set("bots", "0");
        history.replaceState(null, "", `?${query}`);
    }
    const x = new Local();
    const cloth = tablecloth();
    const lab = runLab({
        extra: [x.act, cloth.act],
        hud: (d, el) => {
            const over = el.appendChild(document.createElement("div")),
                table = el.appendChild(document.createElement("div"));
            table.className = "zu-table";
            baseHud(d, table);
            d.view.subscribe(() => (table.hidden = d.view.value.phase === "lobby"));
            table.hidden = true;
            createRoot(over).render(
                <App
                    d={d}
                    x={x}
                    friends={() => friends}
                    clothRef={e => (cloth.el = e)}
                    onOpen={() => (cloth.opened = Date.now())}
                />
            );
        }
    });
    x.bind(lab);
    const friends = new FakeFriends(lab);
    Object.assign(lab, { x, friends });
}

interface AppProps {
    d: Director;
    x: TableExtras;
    /** Made-up friends for a table without a server. Without them, everybody here is real. */
    friends?(): FakeFriends;
    clothRef(e: HTMLElement | null): void;
    onOpen(): void;
    /** Gets the way out, for screens outside the lobby. */ door?: { leave(): void };
    /** Skip the home screen: robots and screenshots. */ quick?: boolean;
}
export function App({ d, x, friends, clothRef, onOpen, door, quick }: AppProps) {
    const invited = readWord(query.get("room") ?? "");
    const [word, setWord] = useState(() => invited ?? newWord());
    // A robot, or somebody who reloaded the page, goes straight back to the table.
    const back = !friends && !!invited && (!!quick || hasSeat(slug(invited)));
    const [seated, setSeated] = useState(back || (!!quick && !!friends));
    const [first, setFirst] = useState<number | null>(null);
    const [name, setName] = useState(() => query.get("name") ?? memory.get("name") ?? pick(NAMES));
    const [look, setLook] = useState(() => Number(memory.get("look") ?? Math.floor(Math.random() * 8)));
    useEffect(() => {
        const on = (e: Event) => {
            setFirst((e as CustomEvent<number>).detail);
            setTimeout(() => setFirst(null), 6000);
        };
        document.addEventListener("firstthrow", on);
        return () => document.removeEventListener("firstthrow", on);
    }, []);
    /** Keep the table in the address, so a reload finds it again. */
    const remember = (w: string | null) => {
        if (w) query.set("room", slug(w));
        else query.delete("room");
        history.replaceState(null, "", `?${query}`);
    };
    const sit = (w: string, guests: boolean) => {
        memory.set("name", name);
        memory.set("look", String(look));
        setWord(w);
        onOpen();
        x.sit(name || pick(NAMES), look, slug(w));
        const made = friends?.();
        if (made) {
            if (guests) {
                made.sit("Kathi");
                made.sit("Flo");
            }
            if (!query.has("quiet")) made.arrive(guests ? 2 : 0);
        } else remember(w);
        setSeated(true);
    };
    const leave = () => {
        const made = friends?.();
        if (made) {
            made.stop();
            for (const p of d.view.value.players) if (p.id !== "me") made.kick(p.id);
        } else remember(null);
        x.leave();
        setSeated(false);
    };
    useEffect(() => {
        if (door) door.leave = leave;
    });
    useEffect(() => {
        if (back) sit(invited!, false);
        // Once, when the page opens.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return (
        <>
            <div
                className="zu"
                ref={clothRef}>
                <div className="zu-hem" />
                {seated ? (
                    <Table
                        d={d}
                        x={x}
                        word={word}
                        friends={friends?.()}
                        leave={leave}
                    />
                ) : (
                    <Home
                        {...{ name, setName, look, setLook, sit }}
                        invited={invited}
                        host={friends ? "Kathi wants" : "They want"}
                    />
                )}
            </div>
            {first !== null && (
                <p
                    className="zu-stopwatch"
                    role="status">
                    First throw after {(first / 1000).toFixed(1)} seconds.
                </p>
            )}
        </>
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

interface HomeProps {
    name: string;
    setName(s: string): void;
    look: number;
    setLook(n: number): void;
    sit(word: string, guests: boolean): void;
    invited: string | null;
    host: string;
}
function Home({ name, setName, look, setLook, sit, invited, host }: HomeProps) {
    const [raw, setRaw] = useState(""),
        [error, setError] = useState(""),
        [dir, setDir] = useState(1),
        [busy, setBusy] = useState(query.get("state") === "running"),
        swipe = useRef<number | null>(null);
    useEffect(() => {
        if (!busy) return;
        const t = setTimeout(() => setBusy(false), 6000);
        return () => clearTimeout(t);
    }, [busy]);
    const turn = (n: number) => {
        setDir(n);
        setLook((look + n + 8) % 8);
        buzz(8);
    };
    const join = (e: FormEvent) => {
        e.preventDefault();
        const w = readWord(raw);
        if (w) return sit(w, true);
        setError(
            raw.trim() ? "No table by that name. Ask again, louder." : "Which table? It's two words."
        );
    };
    const ideas = complete(raw).filter(i => slug(i) !== slug(raw));
    return (
        <main className="zu-home">
            <header>
                <Title />
                {invited ? (
                    <p className="zu-invite">
                        {host} you at
                        <strong>{invited}</strong>
                    </p>
                ) : (
                    <p className="zu-rule">
                        One die. One count. Fifteen is fine,
                        <br />
                        sixteen is your funeral.
                    </p>
                )}
            </header>
            <section
                className="zu-me"
                aria-label="Your seat">
                <button
                    className="zu-arrow"
                    aria-label="Previous face"
                    onClick={() => turn(-1)}>
                    <Arrow left />
                </button>
                <div
                    className="zu-bigmat"
                    style={{ "--look": lookColour(look) } as CSSProperties}
                    onPointerDown={e => (swipe.current = e.clientX)}
                    onPointerUp={e => {
                        const by = e.clientX - (swipe.current ?? e.clientX);
                        if (Math.abs(by) > 30) turn(by < 0 ? 1 : -1);
                    }}>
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
                <button
                    className="zu-arrow"
                    aria-label="Next face"
                    onClick={() => turn(1)}>
                    <Arrow />
                </button>
                <label className="zu-name">
                    <span>They call you</span>
                    <input
                        value={name}
                        maxLength={16}
                        autoComplete="nickname"
                        spellCheck={false}
                        onChange={e => setName(e.target.value)}
                        onFocus={e => e.target.select()}
                    />
                </label>
                <button
                    className="zu-dice"
                    aria-label="Give me another name"
                    onClick={() => setName(pick(NAMES.filter(n => n !== name)))}>
                    <svg
                        viewBox="0 0 24 24"
                        aria-hidden="true">
                        <rect
                            x="3"
                            y="3"
                            width="18"
                            height="18"
                            rx="4"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.4"
                        />
                        <path
                            d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01"
                            stroke="currentColor"
                            strokeWidth="3.6"
                            strokeLinecap="round"
                        />
                    </svg>
                </button>
            </section>
            {invited ? (
                <section className="zu-go">
                    <button
                        className="zu-cta"
                        disabled={busy}
                        onClick={() => sit(invited, true)}>
                        {busy ? "They're mid-round" : "Sit down"}
                    </button>
                    <p className="zu-small">
                        {busy
                            ? "You're in for the next one. Won't be long, they play badly."
                            : "No account, no download, no money."}
                    </p>
                </section>
            ) : (
                <section className="zu-go">
                    <button
                        className="zu-cta"
                        onClick={() => sit(newWord(), false)}>
                        Make a table
                    </button>
                    <form
                        className="zu-join"
                        onSubmit={join}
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
                                aria-describedby="zu-hint"
                                aria-invalid={!!error}
                                onChange={e => {
                                    setRaw(e.target.value);
                                    setError("");
                                }}
                            />
                            <button type="submit">Join</button>
                        </div>
                        <div
                            className="zu-hint"
                            id="zu-hint"
                            role={error ? "alert" : undefined}>
                            {error
                                ? error
                                : ideas.length
                                  ? ideas.map(i => (
                                        <button
                                            key={i}
                                            type="button"
                                            onClick={() => {
                                                setRaw(i);
                                                document.getElementById("zu-word")?.focus();
                                            }}>
                                            {i}
                                        </button>
                                    ))
                                  : "The two words your friends are shouting."}
                        </div>
                    </form>
                </section>
            )}
        </main>
    );
}

const Arrow = ({ left }: { left?: boolean }) => (
    <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        style={{ transform: left ? "scaleX(-1)" : undefined }}>
        <path
            d="M8 4l9 8-9 8z"
            fill="currentColor"
        />
    </svg>
);

function Qr({ text }: { text: string }) {
    const m = useMemo(() => qr(text), [text]);
    return (
        <svg
            viewBox={`-3 -3 ${m.length + 6} ${m.length + 6}`}
            role="img"
            aria-label="QR code that opens this table"
            shapeRendering="crispEdges">
            <path d={m.flatMap((r, y) => r.map((c, i) => (c ? `M${i} ${y}h1v1h-1z` : ""))).join("")} />
        </svg>
    );
}

interface TableProps {
    d: Director;
    x: TableExtras;
    word: string;
    friends?: FakeFriends;
    leave(): void;
}
function Table({ d, x, word, friends, leave }: TableProps) {
    const v = useCell(d.view),
        me = useCell(d.me),
        err = useCell(d.error),
        stake = useCell(x.stake),
        chips = useCell(x.chips),
        bets = useCell(x.bets);
    /** The open betting slip, and against whom. */
    const [slip, setSlip] = useState<{ against: string | null } | null>(null),
        paper = useRef<HTMLDialogElement>(null);
    const name = (id: string) =>
            id === me ? "you" : (v.players.find(p => p.id === id)?.name ?? "somebody"),
        asked = bets.find(b => b.to === me && b.status === "open"),
        running = bets.filter(b => b.status === "on" && (b.from === me || b.to === me)).length,
        lobby = v.phase === "lobby";
    useEffect(() => {
        // Too late once the round starts.
        if (slip && lobby) paper.current?.showModal();
        else paper.current?.close();
    }, [slip, lobby]);
    const [said, setSaid] = useState(""),
        [big, setBig] = useState(false),
        dialog = useRef<HTMLDialogElement>(null);
    const link = `${location.origin}${location.pathname}?${friends ? "v=a&" : ""}room=${slug(word)}`;
    const I = v.players.find(p => p.id === me),
        ready = v.players.filter(p => p.ready).length,
        alone = v.players.length < 2,
        slots = Math.min(MAX_PLAYERS, Math.max(8, Math.ceil((v.players.length + 1) / 4) * 4)),
        [a, b] = word.split("-") as [string, string];
    const say = (s: string) => {
        setSaid(s);
        setTimeout(() => setSaid(o => (o === s ? "" : o)), 2200);
    };
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(link);
            say("Link copied");
        } catch {
            say("Can't copy here. Shout it instead.");
        }
    };
    const share = async () => {
        if (!navigator.share) return copy();
        try {
            await navigator.share({
                title: `Owe Drahn: ${word}`,
                text: `Sit down at ${word}.`,
                url: link
            });
        } catch {
            /* closed the sheet */
        }
    };
    useEffect(() => {
        if (big) dialog.current?.showModal();
        else dialog.current?.close();
    }, [big]);
    const level = STAKES.indexOf(stake);
    const raise = (n: number) => {
        x.setStake(STAKES[Math.min(STAKES.length - 1, Math.max(0, level + n))]!);
        buzz(6);
    };
    const waiting = v.players.filter(p => !p.ready && p.id !== me).map(p => p.name);
    const line = err
        ? err
        : said
          ? said
          : alone
            ? "You need somebody to lose against."
            : I?.ready
              ? waiting.length
                  ? `Waiting for ${
                        waiting.length > 2 ? `${waiting.length} slowpokes` : waiting.join(" and ")
                    }.`
                  : "Here we go."
              : waiting.length
                ? `${ready} of ${v.players.length} are ready.`
                : "Everybody is waiting for you.";
    return (
        <main className="zu-lobby">
            <header className="zu-word">
                <button
                    className="zu-back"
                    onClick={leave}
                    aria-label="Leave the table">
                    <Arrow left />
                </button>
                <p>Shout across the room</p>
                <h1>
                    <span>{a}-</span>
                    <span>{b}</span>
                </h1>
            </header>
            <div className="zu-mid">
                <button
                    className="zu-qr"
                    onClick={() => setBig(true)}
                    aria-label="Show the QR code big">
                    <Qr text={link} />
                    <i>Scan, sit, suffer</i>
                </button>
                <div className="zu-side">
                    <div
                        className="zu-pot"
                        role="group"
                        aria-label="Stake per player in chips">
                        <Chips n={level} />
                        <p
                            className="zu-stake"
                            aria-live="polite">
                            <b>{stake}</b> {stake === 1 ? "chip" : "chips"} each
                        </p>
                        <div>
                            <button
                                aria-label="Lower the stake"
                                disabled={level <= 0}
                                onClick={() => raise(-1)}>
                                −
                            </button>
                            <button
                                aria-label="Raise the stake"
                                disabled={level >= STAKES.length - 1}
                                onClick={() => raise(1)}>
                                +
                            </button>
                        </div>
                        <p className="zu-small">{STAKE_WORDS[level]}</p>
                    </div>
                    <div className="zu-share">
                        <button onClick={share}>Share</button>
                        <button onClick={copy}>Copy link</button>
                    </div>
                </div>
            </div>
            <ul
                className="zu-seats"
                aria-label="Seats">
                {/* Always a few free seats in sight, up to the full thirty. */}
                {Array.from({ length: slots }, (_, i) => {
                    const p = v.players[i];
                    return (
                        <li key={p?.id ?? `free-${i}`}>
                            {p ? (
                                <Mat
                                    p={p}
                                    i={i}
                                    mine={p.id === me}
                                    chips={v.round ? chips[p.id] : undefined}
                                    onFlip={() => {
                                        buzz(12);
                                        d.send({ t: "ready", ready: !p.ready });
                                    }}
                                    onBet={() => setSlip({ against: p.id })}
                                    onKick={() => d.send({ t: "removeBot", target: p.id })}
                                />
                            ) : (
                                <button
                                    className="zu-free"
                                    aria-label={`Seat ${i + 1} is free. Put a bot there.`}
                                    onClick={() => d.send({ t: "addBot" })}>
                                    <span>+</span>
                                    bot
                                </button>
                            )}
                        </li>
                    );
                })}
            </ul>
            <footer className="zu-go">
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
                            className="yes"
                            onClick={() => {
                                buzz(14);
                                x.answer(asked.id, true);
                            }}>
                            Passt
                        </button>
                    </div>
                ) : (
                    <p
                        className={`zu-line ${err ? "bad" : ""}`}
                        role="status">
                        {line}
                    </p>
                )}
                <div className="zu-both">
                    <button
                        className="zu-bet"
                        disabled={alone}
                        aria-label={running ? `Bet. ${running} running.` : "Bet"}
                        onClick={() => setSlip({ against: null })}>
                        Bet
                        {running > 0 && <i>{running}</i>}
                    </button>
                    <button
                        className={`zu-cta ${I?.ready ? "in" : ""}`}
                        data-act="ready"
                        disabled={alone}
                        onClick={() => {
                            buzz(I?.ready ? 8 : [12, 30, 20]);
                            d.send({ t: "ready", ready: !I?.ready });
                        }}>
                        {I?.ready ? "Wait, not yet" : "Passt, I'm in"}
                    </button>
                </div>
                {friends && (
                    <p className="zu-demo">
                        Prototype: your friends are made up.
                        <button onClick={() => friends.sit()}>One more</button>
                        <button onClick={() => friends.ready()}>All ready</button>
                    </p>
                )}
            </footer>
            <dialog
                ref={paper}
                className="zu-slip"
                aria-label="Bets"
                onClose={() => setSlip(null)}
                onClick={e => e.target === e.currentTarget && setSlip(null)}>
                {slip && (
                    <div className="zs">
                        <Slip
                            key={slip.against}
                            {...{ v, me: me ?? "", x, bets, name }}
                            against={slip.against}
                        />
                        <button
                            className="done"
                            onClick={() => setSlip(null)}>
                            Done
                        </button>
                    </div>
                )}
            </dialog>
            <dialog
                ref={dialog}
                className="zu-dialog"
                onClose={() => setBig(false)}
                onClick={() => setBig(false)}>
                <Qr text={link} />
                <strong>{word}</strong>
                <button autoFocus>Put it down</button>
            </dialog>
        </main>
    );
}

function Chips({ n }: { n: number }) {
    const tint = ["#e5331f", "#fffaf0", "#1f6d4a"];
    return (
        <svg
            viewBox="0 0 90 44"
            aria-hidden="true"
            className="zu-chips">
            {Array.from({ length: n * 2 }, (_, i) => {
                const pile = i % 3,
                    h = Math.floor(i / 3);
                return (
                    <g
                        key={i}
                        transform={`translate(${17 + pile * 28 + (h % 2)} ${35 - h * 7})`}>
                        <path
                            d="M-13-4v5a13 5 0 0 0 26 0v-5"
                            fill="#1a1210"
                        />
                        <ellipse
                            cy="-4"
                            rx="13"
                            ry="5"
                            fill={tint[(pile + h) % 3]}
                            stroke="#1a1210"
                            strokeWidth="2"
                        />
                    </g>
                );
            })}
        </svg>
    );
}

interface MatProps {
    p: Player;
    i: number;
    mine: boolean;
    chips?: number;
    onFlip(): void;
    onBet(): void;
    onKick(): void;
}
/** A seat is a beer mat. Face up: still talking. Flipped: ready. */
function Mat({ p, i, mine, chips, onFlip, onBet, onKick }: MatProps) {
    const bot = p.bot && !p.id.startsWith("friend-");
    const style = {
        "--look": lookColour(p.look),
        "--tilt": `${[-5, 3, -2, 6, 4, -4, 2, -6][i]}deg`
    } as CSSProperties;
    const label = `${p.name}${mine ? " (you)" : bot ? ", a bot" : ""}, ${
        !p.connected ? "lost the connection, " : ""
    }${p.ready ? "ready" : "not ready"}`;
    const inside = (
        <span className={`zu-mat ${p.ready ? "flipped" : ""}`}>
            <span className="front">
                <Face
                    look={p.look}
                    bare
                />
            </span>
            <span className="back">
                <svg
                    viewBox="0 0 40 40"
                    aria-hidden="true">
                    <path
                        d="M8 21l8 8L32 11"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="6"
                    />
                </svg>
                passt!
            </span>
        </span>
    );
    return (
        <div
            className={`zu-seat ${p.connected ? "" : "away"}`}
            style={style}>
            {mine ? (
                <button
                    className="zu-flip"
                    aria-label={`${label}. Flip your mat.`}
                    onClick={onFlip}>
                    {inside}
                </button>
            ) : (
                <button
                    className="zu-flip"
                    aria-label={`${label}. Bet against ${p.name}.`}
                    onClick={onBet}>
                    {inside}
                </button>
            )}
            {bot && (
                <button
                    className="zu-kick"
                    aria-label={`Send ${p.name} home`}
                    onClick={onKick}>
                    ×
                </button>
            )}
            <span
                className="zu-who"
                aria-hidden="true">
                {p.name}
                {chips !== undefined && (
                    <em>
                        {chips > 0 ? "+" : chips < 0 ? "−" : ""}
                        {Math.abs(chips)}
                    </em>
                )}
            </span>
        </div>
    );
}
