import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ConnectionManager from "./ConnectionManager";

class FakeSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSED = 3;

    readyState = FakeSocket.OPEN;
    sent = [];
    answersPings = true;

    send(raw) {
        const message = JSON.parse(raw);
        this.sent.push(message.type);
        if (message.type === "ping" && this.answersPings) {
            this.onmessage({ data: '[{"type":"pong"}]' });
        }
    }

    close() {
        this.readyState = FakeSocket.CLOSED;
        this.onclose({ code: 1005, reason: "" });
    }
}

describe("ConnectionManager health check", () => {
    let sockets;
    let manager;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(console, "log").mockReturnValue(undefined);
        vi.spyOn(console, "warn").mockReturnValue(undefined);
        sockets = [];
        class RecordedSocket extends FakeSocket {
            constructor() {
                super();
                sockets.push(this);
            }
        }
        vi.stubGlobal("WebSocket", RecordedSocket);

        manager = new ConnectionManager({ url: "http://server" });
        manager.start();
        sockets[0].onopen();
    });

    afterEach(() => {
        manager.disconnect();
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("keeps an idle connection open while the server answers", () => {
        vi.advanceTimersByTime(10 * 60 * 1000);

        expect(sockets).toHaveLength(1);
        expect(sockets[0].readyState).toBe(FakeSocket.OPEN);
        expect(sockets[0].sent).toContain("ping");
    });

    it("reconnects when the server stops answering", () => {
        sockets[0].answersPings = false;
        vi.advanceTimersByTime(60 * 1000);

        expect(sockets[0].readyState).toBe(FakeSocket.CLOSED);
        expect(sockets.length).toBeGreaterThan(1);
    });
});
