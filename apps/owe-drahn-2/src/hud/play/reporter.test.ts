import { expect, it, vi } from "vitest";
import { Cell } from "../../cell.ts";
import { newState, type GameEvent } from "../../game/engine.ts";
import type { Bet, TableExtras } from "../../net/extras.ts";
import type { Ctx, View } from "../../stage/act.ts";
import { newDesk } from "./desk.ts";
import { reporter } from "./reporter.ts";

// What the pictures of the paper ask the browser while they load.
vi.hoisted(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("location", { search: "" });
    vi.stubGlobal("document", { hidden: false, addEventListener: () => {} });
});

/** A phone at a table of four, a stake of 5. "Resi:3" is Resi with three lives. The id is the name. */
const phone = (who: string, round: number) => {
    const desk = newDesk(),
        x = {
            stake: new Cell(5),
            bets: new Cell<Bet[]>([]),
            antes: new Cell(0)
        } as unknown as TableExtras,
        act = reporter(desk, x);
    const view: View = { ...newState(), phase: "playing", round, lastDie: null, busy: false };
    const seats = (now: string) => {
        view.players = now.split(" ").map((w, look) => {
            const [name = "", lives = "6"] = w.split(":");
            return {
                id: name,
                name,
                look,
                lives: Number(lives),
                bot: false,
                connected: true,
                ready: false,
                wins: 0
            };
        });
    };
    const ctx = {
        view: () => view,
        me: () => "Me",
        clock: { wait: () => Promise.resolve() }
    } as unknown as Ctx;
    const play = (...events: GameEvent[]) => {
        for (const e of events) void act.on![e.type]?.(e as never, ctx);
    };
    const dies = (id: string): GameEvent => ({ type: "died", id, total: 0, livesLost: 1, alive: 1 });
    seats(who);
    return {
        desk,
        x,
        view,
        seats,
        dies,
        play,
        sync: () => act.sync!(view, ctx),
        /** They die in this order, `winner` is left. The bill on the front page. */
        end: async (winner: string, ...dead: string[]) => {
            play(...dead.map(dies));
            view.phase = "over";
            play({ type: "over", winner });
            await Promise.resolve();
            return desk.paper.value?.bill;
        }
    };
};

it("has a bill for whoever comes in the middle of a round", async () => {
    const me = phone("Me Resi:0 Sepp:0 Vroni", 3);
    me.sync();
    expect(await me.end("Vroni", "Me")).toMatchObject({ total: -5, place: "second of four" });
});
it("does not guess the place of whoever was dead by then", async () => {
    const me = phone("Me:0 Resi:0 Sepp Vroni", 3);
    me.sync();
    expect(await me.end("Vroni", "Sepp")).toMatchObject({ total: -5, place: "" });
});
it("begins every round with a clean sheet", async () => {
    const me = phone("Me:0 Resi:0 Sepp Vroni", 3);
    me.sync();
    await me.end("Vroni", "Sepp");
    me.seats("Me Resi Sepp Vroni");
    Object.assign(me.view, { phase: "playing", round: 4 });
    me.play({ type: "started", round: 4, first: "Me" });
    expect(await me.end("Me", "Resi", "Sepp", "Vroni")).toMatchObject({
        total: 15,
        place: "last one standing"
    });
});
it("counts who died while the line was down", async () => {
    const me = phone("Me Resi Sepp Vroni", 1);
    me.play({ type: "started", round: 1, first: "Me" });
    me.seats("Me Resi:0 Sepp Vroni");
    me.sync();
    expect(await me.end("Vroni", "Sepp", "Me")).toMatchObject({ total: -5, place: "second of four" });
});
it("has no bill for whoever only watched", async () => {
    const me = phone("Resi Sepp", 2);
    me.sync();
    expect(await me.end("Resi", "Sepp")).toBeNull();
});
it("knows that the stake of whoever left before we came is still on the table", async () => {
    const me = phone("Me Resi Sepp", 2);
    me.x.antes!.value = 4;
    me.sync();
    expect(await me.end("Me", "Resi", "Sepp")).toMatchObject({ total: 15 });
    const last = phone("Me Resi Sepp", 2);
    last.x.antes!.value = 4;
    last.sync();
    expect(await last.end("Sepp", "Me", "Resi")).toMatchObject({ total: -5, place: "third of four" });
});
it("puts the paper away when the next round began without us", async () => {
    const me = phone("Me Resi", 1);
    me.play({ type: "started", round: 1, first: "Me" });
    await me.end("Me", "Resi");
    me.sync();
    expect(me.desk.paper.value).not.toBeNull();
    Object.assign(me.view, { phase: "playing", round: 2 });
    me.sync();
    expect(me.desk.paper.value).toBeNull();
});
it("knows how many lives the winner has, also when nobody saw them go", async () => {
    const me = phone("Me Resi", 1);
    me.play({ type: "started", round: 1, first: "Me" });
    me.seats("Me Resi:1");
    me.sync();
    await me.end("Resi", "Me");
    expect(me.desk.paper.value?.headline).toBe("Resi by a whisker");
});

const bet = (from: string, to: string, amount: number, status: Bet["status"]): Bet => ({
    id: from + to,
    from,
    to,
    amount,
    status
});
it("pays a bet when the other one walks out, not at the next death", () => {
    const me = phone("Me Resi Sepp Vroni", 1);
    me.play({ type: "started", round: 1, first: "Me" });
    me.x.bets.value = [bet("Me", "Resi", 10, "won")];
    me.play({ type: "left", id: "Resi", name: "Resi" });
    expect(me.desk.stamp.value).toMatchObject({ n: 10, why: "You outlived Resi" });
    me.desk.stamp.value = null;
    me.play(me.dies("Sepp"));
    expect(me.desk.stamp.value).toBeNull();
});
it("adds up what one death costs", () => {
    const me = phone("Me Resi Sepp Vroni", 1);
    me.play({ type: "started", round: 1, first: "Me" });
    me.x.bets.value = [bet("Me", "Resi", 10, "lost"), bet("Sepp", "Me", 5, "won")];
    me.play(me.dies("Me"));
    expect(me.desk.stamp.value).toMatchObject({ n: -15, why: "Resi and Sepp outlived you" });
});
