import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onlineRoom } from "./client.ts";
import type { ServerMsg } from "./protocol.ts";
import { hasSeat } from "./seat.ts";
import { watchTable, type Seen } from "./watch.ts";

const sockets: Socket[] = [];
class Socket {
    readyState = 0;
    sent: { type: string; data?: any }[] = [];
    onopen?: () => void;
    onclose?: () => void;
    onmessage?: (e: { data: string }) => void;
    constructor(readonly url: string) {
        sockets.push(this);
    }
    send(m: string) {
        this.sent.push(JSON.parse(m));
    }
    close() {
        this.drop();
    }
    /** The line comes up. */
    up() {
        this.readyState = 1;
        this.onopen?.();
    }
    drop() {
        this.readyState = 3;
        this.onclose?.();
    }
    say(data: ServerMsg) {
        this.hear({ type: "od2", success: true, data });
    }
    hear(m: { type: string; success: boolean; error?: string; data?: unknown }) {
        this.onmessage?.({ data: JSON.stringify([m]) });
    }
}
const welcome = (key?: string) => ({ t: "welcome", you: "s1", state: {}, key }) as ServerMsg;

const box = () => {
    const kept = new Map<string, string>();
    return {
        getItem: (k: string) => kept.get(k) ?? null,
        setItem: (k: string, v: string) => void kept.set(k, v),
        removeItem: (k: string) => void kept.delete(k)
    };
};
/** Tell this tab that another one wrote into the shared storage. */
let hear: (e: { key: string; newValue: string | null }) => void;
const SEAT = "od2:seat:od2-a-b";
const elsewhere = (tab: string) => {
    const newValue = JSON.stringify({ key: "secret", tab, seen: Date.now() });
    localStorage.setItem(SEAT, newValue);
    hear({ key: SEAT, newValue });
};

beforeEach(() => {
    sockets.length = 0;
    const ears = new Set<typeof hear>();
    hear = e => ears.forEach(f => f(e));
    vi.stubGlobal("WebSocket", Socket);
    vi.stubGlobal("localStorage", box());
    vi.stubGlobal("sessionStorage", box());
    vi.stubGlobal("location", { search: "", hostname: "here" });
    vi.stubGlobal("addEventListener", (_: string, f: typeof hear) => ears.add(f));
    vi.stubGlobal("removeEventListener", (_: string, f: typeof hear) => ears.delete(f));
    vi.useFakeTimers();
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

it("comes back with the key to its seat after the line drops", () => {
    const status: string[] = [];
    onlineRoom(
        "Knödl-Watschn",
        { name: "Resi", look: 3 },
        () => {},
        s => status.push(s)
    );
    sockets[0]!.up();
    expect(sockets[0]!.sent[0]!.data.options).toEqual({ key: "", look: 3 });
    sockets[0]!.say(welcome("secret"));
    sockets[0]!.drop();
    expect(status).toEqual(["retrying"]);
    vi.advanceTimersByTime(1000);
    sockets[1]!.up();
    expect(sockets[1]!.sent[0]).toMatchObject({
        type: "join_room",
        data: { options: { key: "secret" } }
    });
});

it("leaves for good, also while the line is down", () => {
    const got: ServerMsg[] = [],
        room = onlineRoom("a-b", { name: "Resi" }, m => got.push(m));
    sockets[0]!.up();
    sockets[0]!.say(welcome("secret"));
    expect(hasSeat("a-b")).toBe(true);
    sockets[0]!.drop();
    room.close();
    vi.runAllTimers();
    expect(sockets).toHaveLength(1);
    // Something still on its way must not give the seat back.
    sockets[0]!.say(welcome("late"));
    expect(hasSeat("a-b")).toBe(false);
    expect(got).toHaveLength(1);
});

it("tells the server when it leaves", () => {
    const room = onlineRoom("a-b", { name: "Resi" }, () => {});
    sockets[0]!.up();
    room.close();
    expect(sockets[0]!.sent.at(-1)!.type).toBe("leave_room");
});

it("speaks the language of the game server", () => {
    const got: ServerMsg[] = [],
        status: string[] = [],
        room = onlineRoom(
            "A-b",
            { name: "Resi" },
            m => got.push(m),
            s => status.push(s)
        ),
        line = sockets[0]!;
    expect(line.url).toMatch(/^ws:.*\/ws\?game=owedrahn2$/);
    line.up();
    expect(line.sent[0]).toMatchObject({
        type: "join_room",
        data: { gameType: "owedrahn2", roomId: "od2-a-b", playerName: "Resi" }
    });
    line.hear({ type: "join_room_result", success: true });
    expect(status).toEqual(["open"]);
    // Bots are the server's business, everything else is ours.
    room.send({ t: "addBot" });
    room.send({ t: "choose", target: "s2" });
    expect(line.sent.slice(1)).toEqual([
        { type: "add_bot", data: {} },
        { type: "od2", data: { t: "choose", target: "s2" } }
    ]);
});

it("says why something was refused", () => {
    const got: ServerMsg[] = [];
    onlineRoom("a-b", { name: "Resi" }, m => got.push(m));
    sockets[0]!.up();
    for (const type of ["error", "add_bot_result"])
        sockets[0]!.hear({ type, success: false, error: `no ${type}` });
    expect(got).toEqual([
        { t: "error", message: "no error" },
        { t: "error", message: "no add_bot_result" }
    ]);
});

describe("a line that looks open", () => {
    let told: (string | undefined)[][];
    beforeEach(() => {
        told = [];
        onlineRoom(
            "a-b",
            { name: "Resi" },
            () => {},
            (...s) => told.push(s)
        );
    });
    const enter = (s: Socket) => {
        s.up();
        s.hear({ type: "join_room_result", success: true });
        s.say(welcome("secret"));
    };
    it("is asked now and then, and any answer will do", () => {
        enter(sockets[0]!);
        for (let i = 0; i < 5; i++) {
            vi.advanceTimersByTime(12_000);
            expect(sockets[0]!.sent.filter(m => m.type === "ping")).toHaveLength(i + 1);
            sockets[0]!.hear({ type: "pong", success: true });
        }
        expect(sockets).toHaveLength(1);
        expect(told).toEqual([["open"]]);
    });
    it("is given up when nothing comes back, and the seat is not", () => {
        enter(sockets[0]!);
        vi.advanceTimersByTime(12_000 + 6000);
        expect(told.at(-1)![0]).toBe("retrying");
        vi.advanceTimersByTime(1000);
        sockets[1]!.up();
        expect(sockets[1]!.sent[0]!.data.options.key).toBe("secret");
    });
    it("is given up when the server never lets us in", () => {
        sockets[0]!.up();
        vi.advanceTimersByTime(6000);
        expect(told.at(-1)![0]).toBe("retrying");
    });
    it("tries again when the server has no room, and says so", () => {
        sockets[0]!.up();
        sockets[0]!.hear({ type: "join_room_result", success: false, error: "full" });
        expect(told).toEqual([["retrying", "full"]]);
        vi.advanceTimersByTime(1000);
        enter(sockets[1]!);
        expect(told.at(-1)).toEqual(["open"]);
    });
});

it("forgets the key once it only watches", () => {
    onlineRoom("a-b", { name: "Resi" }, () => {});
    sockets[0]!.up();
    sockets[0]!.say(welcome("secret"));
    sockets[0]!.say(welcome());
    expect(hasSeat("a-b")).toBe(false);
});

it("finds the seat again in another tab, and for a while only", () => {
    onlineRoom("a-b", { name: "Resi" }, () => {});
    sockets[0]!.up();
    sockets[0]!.say(welcome("secret"));
    onlineRoom("a-b", { name: "whoever" }, () => {});
    sockets[1]!.up();
    expect(sockets[1]!.sent[0]!.data.options.key).toBe("secret");
    expect(hasSeat("a-b")).toBe(true);
    // The browser was closed all that time.
    vi.setSystemTime(Date.now() + 11 * 60_000);
    // Too long ago to walk straight in. The key may still be good, though.
    expect(hasSeat("a-b")).toBe(false);
    onlineRoom("a-b", { name: "Resi" }, () => {});
    sockets[2]!.up();
    expect(sockets[2]!.sent[0]!.data.options.key).toBe("secret");
});

it("goes quiet when another tab takes the seat, without giving it up", () => {
    const status: string[] = [],
        room = onlineRoom(
            "a-b",
            { name: "Resi" },
            () => {},
            s => status.push(s)
        );
    sockets[0]!.up();
    sockets[0]!.say(welcome("secret"));
    elsewhere("other");
    expect(status).toEqual(["moved"]);
    expect(sockets[0]!.readyState).toBe(3);
    room.close();
    vi.runAllTimers();
    expect(sockets).toHaveLength(1);
    expect(sockets[0]!.sent.map(m => m.type)).toEqual(["join_room"]);
    expect(hasSeat("a-b")).toBe(true);
});

it("lets two people sit on one device with ?guest", () => {
    onlineRoom("a-b", { name: "Resi" }, () => {});
    sockets[0]!.up();
    sockets[0]!.say(welcome("secret"));
    vi.stubGlobal("location", { search: "?room=a-b&guest", hostname: "here" });
    expect(hasSeat("a-b")).toBe(false);
    onlineRoom("a-b", { name: "Sepp" }, () => {});
    sockets[1]!.up();
    expect(sockets[1]!.sent[0]!.data.options.key).toBe("");
});

describe("looking at a table from outside", () => {
    const list = (...rooms: [string, number][]) =>
            sockets[0]!.hear({
                type: "room_list_update",
                success: true,
                data: rooms.map(([roomId, playerCount]) => ({ roomId, playerCount }))
            }),
        kinds = () => sockets[0]!.sent.map(m => m.type),
        person = (name: string, more = {}) => ({
            ...{ name, look: 1, bot: false, connected: true, alive: true },
            ...more
        });
    let told: (Seen | null)[], stop: () => void;
    beforeEach(() => {
        told = [];
        stop = watchTable("a-b", s => told.push(s));
        sockets[0]!.up();
    });
    afterEach(() => stop());

    it("knows a table that is only alone for a moment", () => {
        list(["od2-a-b", 0]);
        list();
        expect(told).toEqual([{ count: 0, away: true }, { count: 0 }]);
        expect(kinds()).toEqual(["get_room_list"]);
    });
    it("does not open a table that is not there", () => {
        list(["od2-x-y", 9]);
        expect(told).toEqual([{ count: 0 }]);
        expect(kinds()).toEqual(["get_room_list"]);
    });
    it("sees who is there without sitting down", () => {
        list(["od2-a-b", 3]);
        expect(sockets[0]!.sent[1]).toMatchObject({
            type: "join_room",
            data: { roomId: "od2-a-b", options: { peek: true } }
        });
        const peek = {
            phase: "playing",
            players: [
                person("Resi"),
                person("Sepp", { bot: true }),
                person("Mizzi", { connected: false })
            ],
            watching: []
        };
        sockets[0]!.hear({ type: "od2", success: true, data: { t: "peek", ...peek } });
        expect(told).toHaveLength(1);
        // A bot and somebody who is gone do not wait for anybody.
        expect(told[0]).toMatchObject({ count: 1, peek });
    });
    it("looks again when somebody comes, and now and then, but not because it looked", () => {
        list(["od2-a-b", 1]);
        list(["od2-a-b", 1]);
        expect(kinds()).toHaveLength(2);
        list(["od2-a-b", 2]);
        expect(kinds()).toHaveLength(3);
        vi.advanceTimersByTime(8000);
        expect(kinds()).toHaveLength(4);
    });
    it("lets a table close that everybody has left", () => {
        list(["od2-a-b", 2]);
        const players = [person("Resi", { connected: false }), person("Sepp", { bot: true })];
        const data = { t: "peek", phase: "playing", players, watching: [] };
        sockets[0]!.hear({ type: "od2", success: true, data });
        vi.advanceTimersByTime(60_000);
        expect(kinds()).toHaveLength(2);
        list(["od2-a-b", 3]);
        expect(kinds()).toHaveLength(3);
    });
    it("gives the seat back that an older server hands out", () => {
        list(["od2-a-b", 2]);
        sockets[0]!.say(welcome("oops"));
        expect(kinds().at(-1)).toBe("leave_room");
        expect(told).toEqual([{ count: 2 }]);
        vi.advanceTimersByTime(60_000);
        list(["od2-a-b", 3]);
        expect(kinds().filter(k => k === "join_room")).toHaveLength(1);
        expect(told.at(-1)).toEqual({ count: 3 });
    });
    it("is over when it is over", () => {
        stop();
        list(["od2-a-b", 3]);
        vi.advanceTimersByTime(60_000);
        expect(told).toEqual([]);
    });
});

it("does not wait for a server that says nothing", () => {
    const told: (Seen | null)[] = [];
    watchTable("a-b", s => told.push(s));
    vi.runAllTimers();
    expect(told).toEqual([null]);
});
