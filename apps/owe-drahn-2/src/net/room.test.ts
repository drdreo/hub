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

/** Everybody but the last one dies. */
const finish = () => {
    while (room.state.phase === "playing") {
        room.state.total = 15;
        room.message(room.state.turn!, { t: "roll" });
    }
};
const ready = (...ids: string[]) => ids.forEach(id => room.message(id, { t: "ready", ready: true }));
const events = () => {
    const m = sent.at(-1)!.msg;
    return m.t === "update" ? m.events : [];
};

it("starts the next round as soon as all are in, and does not reset it later", () => {
    start("a", "b");
    finish();
    ready("a");
    expect(room.state.phase).toBe("over");
    ready("b");
    expect(events().map(e => e.type)).toEqual(["readied", "started", "turn"]);
    expect([room.state.round, room.timers.reset]).toEqual([2, null]);
});
it("needs only the person at a table with bots", () => {
    room.connect("a", "a");
    room.message("a", { t: "addBot" });
    ready("a");
    finish();
    expect(room.state.players.map(p => p.ready)).toEqual([false, true]);
    ready("a");
    expect([room.state.phase, room.state.round]).toEqual(["playing", 2]);
});
it("keeps who is in when the time after a round is up", () => {
    start("a", "b", "c");
    finish();
    ready("a", "c");
    next();
    expect(room.state.phase).toBe("lobby");
    expect(room.state.players.map(p => p.ready)).toEqual([true, false, true]);
    ready("b");
    expect([room.state.phase, room.state.round]).toEqual(["playing", 2]);
});
it("neither waits for whoever is away after a round nor throws them out", () => {
    start("a", "b", "c");
    room.disconnect("a");
    finish();
    ready("b", "c");
    expect([room.state.phase, room.state.round]).toEqual(["playing", 2]);
    expect(seat("a")).toMatchObject({ connected: false, lives: 6 });

    finish();
    now += RoomCore.LOBBY_GRACE_MS - 1; // their time in a lobby would nearly be up
    room.timers.reset = now;
    room.tick();
    expect(room.state.phase).toBe("lobby");
    now += RoomCore.LOBBY_GRACE_MS - 1;
    room.tick();
    expect(seat("a")).toMatchObject({ connected: false, ready: true });
    ready("b", "c");
    expect([room.state.phase, room.state.round, room.state.players.length]).toEqual(["playing", 3, 3]);
});
it("tells the screens who slept through their turn", () => {
    start("a", "b");
    expect(room.timers.turn! - room.timers.from).toBe(30_000);
    next();
    expect(events()[0]).toMatchObject({ type: "rolled", id: "a", slept: true });
    room.message("b", { t: "roll" });
    expect(events()[0]).not.toHaveProperty("slept");
    room.state.total = 14;
    next();
    expect(events()[0]).toMatchObject({ type: "owed", id: "a", slept: true });
    expect(room.timers.turn! - room.timers.from).toBe(5000);
    const at = room.timers.turn;
    room.disconnect("a");
    room.connect("a", "a");
    expect(room.timers.turn).toBe(at); // coming back does not make it longer
    next();
    expect(events()[0]).toMatchObject({ type: "chose", id: "a", slept: true });
    expect(room.timers.turn! - room.timers.from).toBe(30_000);
    room.disconnect("b");
    next();
    expect(events()[0]).not.toHaveProperty("slept");
});
it("lets bots hurry while nothing can happen, and hesitate from 10 up", () => {
    const times = (s: object) =>
        [0, 1].map(luck => RoomCore.botTime({ ...room.state, ...s }, () => luck));
    expect(times({ total: 9 })).toEqual([300, 700]);
    expect(times({ total: 10 })).toEqual([1000, 2500]);
    expect(times({ total: 0, choosing: true })).toEqual([1000, 2500]);
});
it("waits as long as the screens need", () => {
    start("a", "b", "c");
    const beat = () => room.timers.from - now;
    room.message("a", { t: "roll" });
    expect(beat()).toBe(1900);
    room.state.total = 9;
    room.message("b", { t: "roll" });
    expect(beat()).toBe(3300);
    room.state.total = 14;
    room.message("c", { t: "roll" });
    expect(beat()).toBe(3800);
    room.message("a", { t: "roll" });
    expect(beat()).toBe(5300);
    room.state.total = 12;
    room.message("b", { t: "owe" });
    expect(beat()).toBe(1400);
    room.message("b", { t: "choose", target: "c" });
    expect(beat()).toBe(1200);
});

/** Bets as somebody outside keeps them. */
const keeper = () => {
    const k = { open: true, until: null as number | null, late: 0 };
    room.bets = {
        asking: () => k.open,
        tooLate: () => {
            k.open = false;
            k.late++;
        },
        held: until => (k.until = until)
    };
    return k;
};
it("starts as soon as the last bet is answered, when all are ready", () => {
    const k = keeper();
    for (const id of ["a", "b"]) room.connect(id, id);
    ready("a");
    expect(k.until).toBeNull();
    ready("b");
    expect([room.state.phase, k.until]).toEqual(["lobby", now + 8000]);
    k.open = false;
    room.goOn();
    expect([room.state.phase, k.until, k.late]).toEqual(["playing", null, 0]);
});
it("starts without an answer after 8 seconds", () => {
    const k = keeper();
    for (const id of ["a", "b"]) room.connect(id, id);
    ready("a", "b");
    next();
    expect([room.state.phase, k.until, k.late, now]).toEqual(["playing", null, 1, 9000]);
});
it("no longer waits for an answer when somebody is not ready any more", () => {
    const k = keeper();
    for (const id of ["a", "b"]) room.connect(id, id);
    ready("a", "b");
    room.message("a", { t: "ready", ready: false });
    expect([room.state.phase, k.until, wake]).toEqual(["lobby", null, null]);
});
it("lets bots hurry when only they are alive, but never faster than the screens", () => {
    room.connect("me", "me");
    for (let i = 0; i < 3; i++) {
        room.message("me", { t: "addBot" });
        room.state.players.at(-1)!.id = `b${i}`; // the rng is not random here
    }
    ready("me");
    room.state.total = 15;
    room.message("me", { t: "roll" });
    expect(room.timers.from - now).toBe(5300);
    const pause = (total: number) => {
        room.state.total = total;
        next();
        return [room.timers.from - now, room.timers.turn! - room.timers.from];
    };
    expect(pause(1)).toEqual([1900, 75]);
    expect(pause(10)).toEqual([3300, 250]);
    expect(pause(15)).toEqual([1400, 250]); // turned down
});
