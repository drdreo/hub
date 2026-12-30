import { Cell } from "../../src/cell.ts";
import type { State } from "../../src/game/engine.ts";
import type { runLab } from "../../src/labs/lab.ts";
import type { Act } from "../../src/stage/act.ts";

/** Two players bet against each other: whoever survives longer takes the amount from the other. */
export interface Bet {
    id: string;
    from: string;
    to: string;
    amount: number;
    /** won and lost are seen from `from`. */
    status: "open" | "on" | "declined" | "won" | "lost" | "void";
}

/**
 * Everything these prototypes need that the table server can't do yet. The labs talk to this and nothing else,
 * so going online means writing one more class. `Local` below fakes it inside the tab.
 */
export interface TableExtras {
    /** Chips everyone puts in per round. The last one alive takes the lot. */ stake: Cell<number>;
    /** Running balance per player id, over all rounds. Chips only. */ chips: Cell<
        Record<string, number>
    >;
    bets: Cell<Bet[]>;
    /** Take a seat with a name and a look. Also used to change them in the lobby. */
    sit(name: string, look: number): void;
    setStake(n: number): void;
    propose(to: string, amount: number): void;
    answer(bet: string, yes: boolean): void;
    cancel(bet: string): void;
}

/** Bets close at this count: from here everybody can see who is in trouble. */
export const BETS_CLOSE = 10;
export const STAKES = [0, 1, 2, 5, 10, 25, 50];

type Lab = ReturnType<typeof runLab>;

export class Local implements TableExtras {
    stake = new Cell(5);
    chips = new Cell<Record<string, number>>({});
    bets = new Cell<Bet[]>([]);
    private lab?: Lab;
    private n = 0;

    /** Settles bets when the audience sees the moment, so a payout never spoils a throw. */
    act: Act = {
        name: "extras",
        on: {
            died: e => this.settle(e.id),
            left: e => {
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
    bind(lab: Lab) {
        this.lab = lab;
    }
    private get table(): State {
        return this.lab!.room.room.state;
    }
    private pay(id: string, n: number) {
        this.chips.value = { ...this.chips.value, [id]: (this.chips.value[id] ?? 0) + n };
    }
    private settle(dead: string) {
        this.bets.value = this.bets.value.map(b => {
            if (b.from !== dead && b.to !== dead) return b;
            if (b.status === "open") return { ...b, status: "void" };
            if (b.status !== "on") return b;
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
    setStake(n: number) {
        this.stake.value = n;
    }
    propose(to: string, amount: number) {
        this.offer("me", to, amount);
    }
    /** Locally anyone can offer: the bots do it too. */
    offer(from: string, to: string, amount: number) {
        const alive = (id: string) => this.table.players.some(p => p.id === id && p.lives > 0);
        if (from === to || !alive(from) || !alive(to)) return;
        if (this.bets.value.some(b => b.status === "open" && b.from === from)) return;
        const id = `bet${++this.n}`;
        this.bets.value = [...this.bets.value, { id, from, to, amount, status: "open" }];
        return id;
    }
    answer(bet: string, yes: boolean) {
        this.bets.value = this.bets.value.map(b =>
            b.id === bet && b.status === "open" ? { ...b, status: yes ? "on" : "declined" } : b
        );
    }
    cancel(bet: string) {
        this.bets.value = this.bets.value.filter(b => b.id !== bet || b.status !== "open");
    }
}
