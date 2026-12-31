import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Cell, useCell } from "../../src/cell.ts";
import { MAX_PLAYERS } from "../../src/game/engine.ts";
import { baseHud } from "../../src/hud/base.tsx";
import { Home } from "../../src/hud/lobby/home.tsx";
import { NAMES, readInvitedBy } from "../../src/hud/lobby/lines.ts";
import { Lobby } from "../../src/hud/lobby/lobby.tsx";
import { hear } from "../../src/hud/lobby/told.ts";
import "../../src/hud/lobby/lobby.css";
import { runLab } from "../../src/labs/lab.ts";
import type { LinkStatus } from "../../src/net/client.ts";
import { hasSeat } from "../../src/net/seat.ts";
import type { Act, Ctx } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import type { Director } from "../../src/stage/director.ts";
import { Local, type TableExtras } from "./extras.ts";
import { calm, fonts, memory, pick, query } from "./shared.tsx";
import { readWord, slug } from "./words.ts";
import "./zuwabitten.css";

const FRIENDS = ["Kathi", "Flo", "Steff", "Jakob", "Lena"];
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
        /** When this player sat down. */ opened: 0
    };
    let run = 0,
        /** It is being pulled or laid, or waits for the place under it. */ moving = false;
    /** Where it belongs when nothing moves it: on the table in the lobby, out of the way otherwise. */
    const rest = ({ stage, view }: Ctx) => {
        const el = c.el!,
            lobby = view().phase === "lobby";
        el.style.transform = el.style.opacity = "";
        el.style.visibility = lobby ? "" : "hidden";
        stage.covered = lobby;
    };
    /** One movement at a time. A newer one wins, and the older one stops touching the cloth. */
    const move = async (ctx: Ctx, how: (still: () => boolean) => Promise<unknown>) => {
        const my = ++run,
            still = () => my === run;
        moving = true;
        await how(still);
        if (!still()) return;
        moving = false;
        if (c.el) rest(ctx);
    };
    const placed = (ctx: Ctx) =>
        Promise.race([
            ctx.shared.house?.ready(),
            // By a real clock: the show may stand still.
            new Promise(r => setTimeout(r, 4000))
        ]);
    const act: Act = {
        name: "cloth",
        sync(v, ctx) {
            // Somebody came back in the middle of a round: the cloth stays until the place behind it is built.
            void move(ctx, async () => v.phase !== "lobby" && (await placed(ctx)));
        },
        update(_dt, _t, ctx) {
            // The page can be slower than the game: then the cloth only appears once the round is on.
            const el = c.el,
                lobby = ctx.view().phase === "lobby";
            if (!el || moving) return;
            if (lobby === (el.style.visibility === "hidden") || lobby !== ctx.stage.covered) rest(ctx);
        },
        signal: (from, kind, _data, ctx) => hear(from, kind, ctx.me()),
        on: {
            started: (_e, ctx) =>
                move(ctx, async still => {
                    const el = c.el;
                    if (!el || el.style.visibility === "hidden") return;
                    const css = (k: "transform" | "opacity", v: string) => still() && (el.style[k] = v);
                    await placed(ctx);
                    if (!still()) return;
                    ctx.stage.covered = false;
                    if (calm()) return ctx.clock.tween(300, k => css("opacity", String(1 - k)));
                    // The old tablecloth trick: a breath, then one hard pull.
                    await ctx.clock.wait(420);
                    await ctx.clock.tween(
                        180,
                        k => css("transform", `translateY(${-14 * k}px)`),
                        ease.out
                    );
                    await ctx.clock.tween(
                        560,
                        k =>
                            css(
                                "transform",
                                `translateY(calc(${-14 * (1 - k)}px + ${k * 108}%)) skewY(${
                                    Math.sin(k * Math.PI) * 4
                                }deg)`
                            ),
                        ease.in
                    );
                }),
            rolled() {
                if (!c.opened) return;
                document.dispatchEvent(
                    new CustomEvent("firstthrow", { detail: Date.now() - c.opened })
                );
                c.opened = 0;
            },
            reset: (_e, ctx) =>
                move(ctx, async still => {
                    const el = c.el;
                    if (!el || calm()) return;
                    el.style.visibility = el.style.opacity = "";
                    await ctx.clock.tween(
                        520,
                        k => still() && (el.style.transform = `translateY(${-105 * (1 - k)}%)`),
                        ease.out
                    );
                })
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
    /** What decides about the place when it is not the table's name. */ code?: string;
    clothRef(e: HTMLElement | null): void;
    onOpen(): void;
    /** Gets the way out, for screens outside the lobby. */ door?: { leave(): void };
    /** Skip the home screen: robots and screenshots. */ quick?: boolean;
}
const isFriend = (id: string) => id.startsWith("friend-");
const NEVER = new Cell<LinkStatus>("open");
/** The way in: front door, invitation, lobby. What they look like is in src/hud/lobby. */
export function App({ d, x, friends, code, clothRef, onOpen, door, quick }: AppProps) {
    const asked = query.get("room") ?? "";
    const [word, setWord] = useState(() => readWord(asked));
    // A robot, or somebody who sat here a moment ago, goes straight back to the table.
    const back = !friends && !!word && (!!quick || hasSeat(slug(word)));
    const [seated, setSeated] = useState(back || (!!quick && !!friends));
    const [first, setFirst] = useState<number | null>(null);
    const [name, setName] = useState(() => query.get("name") ?? memory.get("name") ?? "");
    const [madeUp, setMadeUp] = useState(() => pick(NAMES));
    const [look, setLook] = useState(() => Number(memory.get("look") ?? Math.floor(Math.random() * 8)));
    const [by] = useState(() => readInvitedBy(query.get("by")));
    const link = useCell(x.link ?? NEVER);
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
        query.delete("by");
        history.replaceState(null, "", query.size ? `?${query}` : location.pathname);
    };
    const sit = (w: string) => {
        // A made-up name is not theirs: next time they are asked again.
        if (name.trim()) memory.set("name", name.trim());
        memory.set("look", String(look));
        setWord(w);
        onOpen();
        x.sit(name.trim() || madeUp, look, slug(w));
        const made = friends?.();
        if (made) {
            const guest = w === word;
            if (guest) {
                made.sit("Kathi");
                made.sit("Flo");
            }
            if (!query.has("quiet")) made.arrive(guest ? 2 : 0);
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
        setWord(null);
        setSeated(false);
    };
    useEffect(() => {
        if (door) door.leave = leave;
    });
    useEffect(() => {
        if (back) sit(word!);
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
                    <Lobby
                        {...{ d, x, leave }}
                        word={word ?? "Knödl-Watschn"}
                        code={code}
                        madeUp={isFriend}
                    />
                ) : (
                    <Home
                        {...{ name, madeUp, setMadeUp, setName, look, setLook, sit }}
                        invited={word}
                        by={by}
                        typo={word ? "" : asked}
                        goTo={w => {
                            if (!friends) remember(w);
                            setWord(w);
                        }}
                        online={!friends}
                    />
                )}
            </div>
            {seated && link === "moved" && (
                <div
                    className="zu-moved"
                    role="alertdialog"
                    aria-label="You moved to another tab">
                    <div>
                        <h2>You're sitting over there now.</h2>
                        <p>This table is open in another tab, and your seat went with it.</p>
                        <button
                            autoFocus
                            onClick={() => sit(word!)}>
                            Sit here again
                        </button>
                    </div>
                </div>
            )}
            {/* How long it takes from the link to the first throw. Only the lab wants to know. */}
            {first !== null && location.pathname.includes("/labs/drumherum") && (
                <p
                    className="zu-stopwatch"
                    role="status">
                    First throw after {(first / 1000).toFixed(1)} seconds.
                </p>
            )}
        </>
    );
}
