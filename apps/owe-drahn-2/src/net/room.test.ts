import { beforeEach, expect, it } from "vitest";
import { RoomCore } from "./room.ts";
import type { ServerMsg } from "./protocol.ts";

let now: number, wake: number | null, sent: { to: string | null; msg: ServerMsg }[], room: RoomCore;
beforeEach(() => {
    now = 1000;
    wake = null;
    sent = [];
    room = new RoomCore({
        now: () => now,
        rng: () => 0, // the first seat starts and every roll is a 1
        send: (to, msg) => sent.push({ to, msg }),
        wake: at => (wake = at)
    });
});
/** Jump to the time the room asked to be woken at. */
const next = () => {
    expect(wake).not.toBeNull();
    now = wake!;
    room.tick();
};
const start = (...ids: string[]) => {
    for (const id of ids) room.connect(id, id);
    for (const id of ids) room.message(id, { t: "ready", ready: true });
    expect([room.state.phase, room.state.turn]).toEqual(["playing", ids[0]]);
};
const seat = (id: string) => room.state.players.find(p => p.id === id);

it("starts as soon as a bot joins somebody who is ready, and the bot plays when its time comes", () => {
    room.connect("me", "Resi");
    room.message("me", { t: "ready", ready: true });
    expect(room.state.phase).toBe("lobby");
    room.message("me", { t: "addBot" });
    expect(room.state.phase).toBe("playing");
    room.message("me", { t: "roll" });
    const bot = room.state.turn!;
    expect(seat(bot)!.bot).toBe(true);
    now = wake! - 1;
    room.tick();
    expect(room.state.rolls).toBe(1);
    next();
    expect([room.state.rolls, room.state.turn]).toEqual([2, "me"]);
});
it("plays for whoever lets the clock run out, until the round is over and the table resets", () => {
    start("a", "b");
    for (let i = 0; room.state.phase === "playing"; i++) {
        expect(i).toBeLessThan(1000);
        next();
    }
    expect(room.state.phase).toBe("over");
    const over = now;
    next();
    expect(room.state.phase).toBe("lobby");
    expect(now - over).toBeGreaterThanOrEqual(RoomCore.RESET_MS);
});
it("gives a dropped player's seat away in the lobby, but not during a round", () => {
    for (const id of ["a", "b"]) room.connect(id, id);
    room.disconnect("a");
    now += RoomCore.LOBBY_GRACE_MS - 1;
    room.tick();
    expect(seat("a")).toMatchObject({ connected: false });
    now++;
    room.tick();
    expect(seat("a")).toBeUndefined();

    start("b", "c", "d");
    room.disconnect("c");
    now += RoomCore.LOBBY_GRACE_MS;
    room.tick();
    expect(seat("c")).toMatchObject({ connected: false });
    room.connect("c", "c");
    expect(seat("c")).toMatchObject({ connected: true });
});
it("keeps the turn clock when someone else drops or leaves", () => {
    start("a", "b", "c", "d");
    room.message("a", { t: "roll" });
    const { turn, from } = room.timers;
    now += 100;
    room.disconnect("c");
    room.message("d", { t: "leave" });
    room.connect("c", "c");
    expect(room.timers).toMatchObject({ turn, from });
    // The one on turn drops: less time. Back again: not a second more than before.
    room.disconnect("b");
    expect(room.timers.turn).toBe(from + RoomCore.AWAY_TURN_MS);
    room.connect("b", "b");
    expect(room.timers.turn).toBe(turn);
});
it("tells only the asker about a refused move", () => {
    start("a", "b");
    sent = [];
    room.message("b", { t: "roll" });
    expect(sent).toEqual([{ to: "b", msg: { t: "error", message: "Not your turn." } }]);
});
it("lets the one who turned it down choose who is next", () => {
    start("a", "b", "c");
    room.state.total = 12;
    room.message("a", { t: "owe" });
    room.message("a", { t: "choose", target: "c" });
    expect([room.state.turn, room.state.total]).toEqual(["c", 0]);
});
it("does not wait long for whoever is away when their turn comes", () => {
    start("a", "b");
    room.disconnect("b");
    room.message("a", { t: "roll" });
    expect(room.timers.turn! - room.timers.from).toBe(6000);
});
it("sends bots home, but only from the lobby", () => {
    room.connect("a", "a");
    room.connect("b", "b");
    for (let i = 0; i < 2; i++) {
        room.state.players.forEach(p => p.bot && (p.id = `bot-${i}`)); // the rng is not random here
        room.message("a", { t: "addBot" });
    }
    const [first, second] = room.state.players.filter(p => p.bot);
    expect(first!.name).not.toBe(second!.name);
    room.message("a", { t: "removeBot", target: "b" });
    expect(seat("b")).toBeDefined();
    room.message("a", { t: "removeBot", target: first!.id });
    expect(room.state.players.map(p => p.id)).toEqual(["a", "b", second!.id]);
    for (const id of ["a", "b"]) room.message(id, { t: "ready", ready: true });
    room.message("a", { t: "removeBot" });
    expect(seat(second!.id)).toBeDefined();
});
it("asks everybody again after a new stake", () => {
    for (const id of ["a", "b", "c"]) room.connect(id, id);
    for (const id of ["a", "b"]) room.message(id, { t: "ready", ready: true });
    room.message("b", { t: "stake", amount: 50 });
    expect(room.state.players.map(p => p.ready)).toEqual([false, true, false]);
});
