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
    constructor() {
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
        this.onmessage?.({ data: JSON.stringify([{ type: "od2", success: true, data }]) });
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
