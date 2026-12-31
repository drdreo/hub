import { Cell } from "../../src/cell.ts";
import type { runLab } from "../../src/labs/lab.ts";
import { type Bet, type TableExtras } from "../../src/net/extras.ts";
import type { Act } from "../../src/stage/act.ts";

export { STAKES, type Bet, type TableExtras } from "../../src/net/extras.ts";

type Lab = ReturnType<typeof runLab>;

/** Chips and bets for a table that lives in this tab, with people who are made up. */
export class Local implements TableExtras {
    stake = new Cell(5);
    chips = new Cell<Record<string, number>>({});
    bets = new Cell<Bet[]>([]);
    place = new Cell("");
    private lab?: Lab;
    private n = 0;

    /** Settles bets when the audience sees the moment, so a payout never spoils a throw. */
    act: Act = {
        name: "extras",
        on: {
            // Nobody said yes in time.
            started: () => {
                this.bets.value = this.bets.value.map(b =>
                    b.status === "open" ? { ...b, status: "void" } : b
                );
            },
            died: e => this.settle(e.id),
            left: (e, ctx) => {
                // Walking out of a round is not a way out of a bet.
                if (ctx.view().phase === "playing") this.settle(e.id);
                this.bets.value = this.bets.value.map(b =>
                    (b.from === e.id || b.to === e.id) && (b.status === "open" || b.status === "on")
                        ? { ...b, status: "void" }
                        : b
                );
            },
            over: (e, ctx) => {
                const all = ctx.view().players;
                for (const p of all)
                    this.pay(
                        p.id,
                        p.id === e.winner ? this.stake.value * (all.length - 1) : -this.stake.value
                    );
                this.bets.value = this.bets.value.map(b =>
                    b.status === "open" || b.status === "on" ? { ...b, status: "void" } : b
                );
            },
            reset: () => {
                this.bets.value = [];
            }
        }
    };
    private get lobby() {
        return !this.lab || this.lab.d.view.value.phase === "lobby";
    }
    bind(lab: Lab) {
        this.lab = lab;
    }
    private pay(id: string, n: number) {
        this.chips.value = { ...this.chips.value, [id]: (this.chips.value[id] ?? 0) + n };
    }
    private settle(dead: string) {
        this.bets.value = this.bets.value.map(b => {
            if (b.status !== "open" && b.status !== "on") return b;
            if (b.from !== dead && b.to !== dead) return b;
            // Nobody had said yes yet.
            if (b.status === "open") return { ...b, status: "void" };
            const winner = b.from === dead ? b.to : b.from;
            this.pay(winner, b.amount);
            this.pay(dead, -b.amount);
            return { ...b, status: winner === b.from ? "won" : "lost" };
        });
    }
    /** The engine hands out looks and has no rename, so the fake edits its own table and tells everyone. */
    sit(name: string, look: number) {
        const room = this.lab!.room.room,
            me = room.state.players.find(p => p.id === "me");
        if (!me) return room.connect("me", name);
        const holder = room.state.players.find(p => p.look === look && p.id !== "me");
        if (holder) holder.look = me.look;
        me.look = look;
        me.name = name.trim().slice(0, 16) || "Gast";
        this.lab!.d.receive({ t: "welcome", you: "me", state: structuredClone(room.state) });
    }
    leave() {
        /* the made-up friends go by themselves */
    }
    setStake(n: number) {
        if (!this.lobby || n === this.stake.value) return;
        this.stake.value = n;
        this.lab?.d.send({ t: "stake", amount: n });
    }
    setPlace(id: string) {
        if (this.lobby) this.place.value = id;
    }
    propose(to: string, amount: number) {
        this.offer("me", to, amount);
    }
    /** Locally anyone can offer: the bots do it too. */
    offer(from: string, to: string, amount: number) {
        if (!this.lobby) return;
        // One bet per pair, and one question at a time.
        const live = this.bets.value.filter(b => b.status === "open" || b.status === "on");
        if (live.some(b => b.status === "open" && b.from === from)) return;
        if (live.some(b => [b.from, b.to].includes(from) && [b.from, b.to].includes(to))) return;
        this.add({ from, to, amount, status: "open" });
    }
    answer(bet: string, yes: boolean) {
        if (!this.lobby) return;
        this.bets.value = this.bets.value.map(b =>
            b.id === bet && b.status === "open" ? { ...b, status: yes ? "on" : "declined" } : b
        );
    }
    cancel(bet: string) {
        this.bets.value = this.bets.value.filter(b => b.id !== bet || b.status !== "open");
    }
    private add(b: Omit<Bet, "id">) {
        this.bets.value = [...this.bets.value, { ...b, id: `bet${++this.n}` }];
    }
}
