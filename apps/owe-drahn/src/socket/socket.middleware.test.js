import { beforeEach, describe, expect, it, vi } from "vitest";
import { gameLeave } from "../game/game.actions";
import { joinRoom, reconnect } from "./socket.actions";
import { createSocketMiddleware } from "./socket.middleware";

const connection = vi.hoisted(() => ({
    listeners: {},
    on: (event, callback) => (connection.listeners[event] = callback),
    send: vi.fn(),
    clearQueue: () => undefined,
    connect: vi.fn()
}));
vi.mock("./ConnectionManager", () => ({ getConnectionManager: () => connection }));

const fakeStorage = () => {
    const items = new Map();
    return {
        getItem: key => items.get(key) ?? null,
        setItem: (key, value) => items.set(key, value),
        removeItem: key => items.delete(key)
    };
};

describe("seat token", () => {
    let dispatch;
    let log;

    const receive = (type, data, success = true) =>
        connection.listeners.message({ data: JSON.stringify([{ type, success, data }]) });
    const lastSent = () => connection.send.mock.lastCall;

    beforeEach(() => {
        vi.stubGlobal("sessionStorage", fakeStorage());
        vi.stubGlobal("localStorage", fakeStorage());
        log = vi.spyOn(console, "log").mockReturnValue(undefined);
        vi.spyOn(console, "error").mockReturnValue(undefined);
        connection.send.mockClear();
        const store = { getState: () => ({ socket: {} }), dispatch: vi.fn() };
        dispatch = createSocketMiddleware()(store)(() => undefined);
    });

    it("is requested when joining and used to reconnect", () => {
        dispatch(joinRoom("room", "me"));
        expect(lastSent()).toEqual(["join_room", expect.objectContaining({ useToken: true })]);

        receive("join_room_result", { clientId: "1", roomId: "room", token: "secret" });
        dispatch(reconnect("1", "room"));
        expect(lastSent()).toEqual([
            "reconnect",
            { clientId: "1", roomId: "room", token: "secret", takeOver: true }
        ]);
        expect(log).not.toHaveBeenCalled();
    });

    it("keeps malformed message contents out of the console", () => {
        connection.listeners.message({ data: "private-message-content" });
        expect(console.error).toHaveBeenCalledWith("Error handling WebSocket message", "SyntaxError");
    });

    it("does not take the seat from another tab when it comes from the backup", () => {
        receive("join_room_result", { clientId: "1", roomId: "room", token: "secret" });
        vi.stubGlobal("sessionStorage", fakeStorage()); // a new tab
        dispatch(reconnect("1", "room"));
        expect(lastSent()[1]).toMatchObject({ token: "secret", takeOver: false });
    });

    it("does not keep the tab offline after leaving, if the player had continued in another tab", () => {
        connection.connect.mockClear();
        dispatch(gameLeave());
        expect(connection.connect).toHaveBeenCalled();
    });

    it("is forgotten when leaving and when the seat is gone", () => {
        for (const end of [
            () => dispatch(gameLeave()),
            () => receive("reconnect_result", undefined, false)
        ]) {
            receive("join_room_result", { clientId: "1", roomId: "room", token: "secret" });
            end();
            expect(sessionStorage.getItem("token")).toBeNull();
            expect(localStorage.getItem("token_backup")).toBeNull();
        }
    });
});
