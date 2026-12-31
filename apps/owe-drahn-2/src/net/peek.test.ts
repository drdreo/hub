import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { peekTable } from "./peek.ts";

/** A line to a server that says what it is told to. */
class FakeSocket {
    static last: FakeSocket;
    sent: { type: string; data?: any }[] = [];
    closed = false;
    onopen?: () => void;
    onclose?: (() => void) | null;
    onmessage?: ((e: { data: string }) => void) | null;
    constructor() {
        FakeSocket.last = this;
    }
    send(s: string) {
        this.sent.push(JSON.parse(s));
    }
    close() {
        this.closed = true;
    }
    say(type: string, data: unknown) {
        this.onmessage?.({ data: JSON.stringify([{ type, success: true, data }]) });
    }
}
beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", FakeSocket);
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});
const look = () => {
    const seen = peekTable("Semmel-Dackel"),
        ws = FakeSocket.last;
    ws.onopen!();
    return { seen, ws };
};
const LIST = [{ roomId: "od2-semmel-dackel", playerCount: 2 }];

it("sees who sits there, without a seat", async () => {
    const { seen, ws } = look(),
        table = { t: "peek", phase: "playing", players: [], watching: [] };
    ws.say("room_list_update", LIST);
    ws.say("room_list_update", LIST);
    expect(ws.sent.map(m => m.type)).toEqual(["get_room_list", "join_room"]);
    expect(ws.sent[1]!.data).toMatchObject({ roomId: "od2-semmel-dackel", options: { peek: true } });
    ws.say("od2", table);
    expect(await seen).toEqual(table);
    expect(ws.closed).toBe(true);
});
it("does not make a table by looking for it", async () => {
    const { seen, ws } = look();
    ws.say("room_list_update", [{ roomId: "od2-somebody-else", playerCount: 2 }]);
    expect(await seen).toBe("nobody");
    expect(ws.sent.map(m => m.type)).toEqual(["get_room_list"]);
});
it("gives the seat back that an older server hands out", async () => {
    const { seen, ws } = look();
    ws.say("room_list_update", LIST);
    ws.say("od2", { t: "welcome", you: "s3", key: "secret" });
    expect(await seen).toBeNull();
    expect(ws.sent.at(-1)!.type).toBe("leave_room");
});
it("gives up on a server that is not there", async () => {
    const { seen } = look();
    vi.advanceTimersByTime(3000);
    expect(await seen).toBeNull();
});
