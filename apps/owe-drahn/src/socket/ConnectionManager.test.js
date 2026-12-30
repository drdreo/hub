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

describe("ConnectionManager server URL", () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it.each([
        ["localhost", false, "http://localhost:6970", "http://localhost:6970"],
        ["localhost", false, "", "http://localhost:6969"],
        ["localhost", true, "https://live", "http://localhost:6969"],
        ["owe-drahn.example", true, "https://live", "https://live"]
    ])(
        "on %s with PROD=%s and VITE_GAMESERVER_URL=%s is %s",
        (hostname, prod, configured, expected) => {
            vi.stubEnv("PROD", prod);
            vi.stubEnv("VITE_GAMESERVER_URL", configured);
            vi.stubGlobal("location", { hostname, protocol: "http:" });

            expect(ConnectionManager.prototype._getServerUrl()).toBe(expected);
        }
    );
});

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

    it("does not reconnect by itself when the player continued in another tab", () => {
        sockets[0].readyState = FakeSocket.CLOSED;
        sockets[0].onclose({ code: 4001, reason: "" });
        vi.advanceTimersByTime(60 * 1000);

        expect(sockets).toHaveLength(1);
    });

    it("forgets moves made before and after the player continued in another tab", () => {
        sockets[0].readyState = FakeSocket.CLOSED;
        manager.send("roll");
        sockets[0].onclose({ code: 4001, reason: "" });
        manager.send("loseLife");

        manager.connect(); // looking at the tab again
        manager.send("ready", true);
        sockets[1].onopen();

        expect(sockets[1].sent).toEqual(["ready"]);
    });

    it("stays offline when the network is back, until the player looks at it again", () => {
        sockets[0].readyState = FakeSocket.CLOSED;
        sockets[0].onclose({ code: 4001, reason: "" });
        const connect = vi.spyOn(manager, "connect"); // the managers of earlier tests also listen

        window.dispatchEvent(new Event("online"));
        expect(connect).not.toHaveBeenCalled();

        document.dispatchEvent(new Event("visibilitychange"));
        expect(connect).toHaveBeenCalledOnce();
    });

    it("keeps its connection when an older one is reported as replaced", () => {
        sockets[0].readyState = FakeSocket.CLOSED;
        manager.connect();
        sockets[1].onopen();
        sockets[0].onclose({ code: 4001, reason: "" });
        sockets[1].close();
        vi.advanceTimersByTime(60 * 1000);

        expect(sockets).toHaveLength(3);
    });
});
