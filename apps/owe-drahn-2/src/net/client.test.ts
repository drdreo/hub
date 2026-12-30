import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { hasSeat, onlineRoom } from "./client.ts";
import type { ServerMsg } from "./protocol.ts";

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

beforeEach(() => {
    sockets.length = 0;
    const kept = new Map<string, string>();
    vi.stubGlobal("WebSocket", Socket);
    vi.stubGlobal("sessionStorage", {
        getItem: (k: string) => kept.get(k) ?? null,
        setItem: (k: string, v: string) => void kept.set(k, v),
        removeItem: (k: string) => void kept.delete(k)
    });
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
    vi.runAllTimers();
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
    for (const type of ["error", "add_bot_result", "join_room_result"])
        sockets[0]!.hear({ type, success: false, error: `no ${type}` });
    expect(got).toEqual([
        { t: "error", message: "no error" },
        { t: "error", message: "no add_bot_result" },
        { t: "error", message: "no join_room_result" }
    ]);
});

it("forgets the key once it only watches", () => {
    onlineRoom("a-b", { name: "Resi" }, () => {});
    sockets[0]!.up();
    sockets[0]!.say(welcome("secret"));
    sockets[0]!.say(welcome());
    expect(hasSeat("a-b")).toBe(false);
});
