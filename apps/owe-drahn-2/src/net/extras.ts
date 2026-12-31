import { Cell } from "../cell.ts";
import { newState, type GameEvent } from "../game/engine.ts";
import type { Act } from "../stage/act.ts";
import { onlineRoom, type Connection, type LinkStatus } from "./client.ts";
import type { ClientMsg, ServerMsg } from "./protocol.ts";

/**
 * A bet between two players on themselves: whoever survives longer takes the other's chips.
 * Made and taken in the lobby. Once the round starts it is too late for both.
 */
export interface Bet {
    id: string;
    from: string;
    to: string;
    amount: number;
    /** `won` and `lost` are from the side of `from`. */ status:
        "open" | "on" | "declined" | "won" | "lost" | "void";
}
/** Somebody without a seat: they came during a round, or the table was full. They play as soon as there is one. */
export interface Watcher {
    name: string;
    /** The face they want. If it is taken by then, they get another one. */ look: number;
}
/**
 * What the next round waits for, if there is a limit to it. `answer`: everybody is ready, but a bet is still open. Then
 * it starts without. `ready`: the round is over, and it starts as soon as everybody is in. Then the lobby comes back.
 */
export interface Wait {
    for: "answer" | "ready";
    /** By the clock of this device. */ until: number;
}
/** Everything about chips, and who and what the table waits for. The server's twin is apps/gameserver/games/owe_drahn_2/extras.go. */
export interface Extras {
    stake: number;
    chips: Record<string, number>;
    bets: Bet[];
    /** How many put their stake in this round. Some may have left since. An older server does not send it. */
    antes?: number;
    /** What somebody picked in the lobby, see src/places. An older server does not send it. */ place?: string;
    watching?: Watcher[];
    /** `left`: ms when it was sent. */ wait?: { for: Wait["for"]; left: number } | null;
}

/** What the table's screens need besides the game itself: a seat, chips and bets. */
export interface TableExtras {
    /** Chips everyone puts in per round. The last one alive takes the lot. */ stake: Cell<number>;
    /** Running balance per player id, over all rounds. Chips only. */ chips: Cell<
        Record<string, number>
    >;
    bets: Cell<Bet[]>;
    /** How many put their stake in this round, if the server says so. */ antes?: Cell<number>;
    /** Where the table plays: a place, "tour", or "" when its name decides. */ place: Cell<string>;
    watching: Cell<Watcher[]>;
    wait: Cell<Wait | null>;
    /** The line to the server, if there is one. */ link?: Cell<LinkStatus>;
    /** Shows payouts at the moment the audience sees them. Has to come before every act that reads them. */ act: Act;
    /** Take a seat with a name and a look, at the table with this code. */
    sit(name: string, look: number, code: string): void;
    leave(): void;
    setStake(n: number): void;
    setPlace(id: string): void;
    propose(to: string, amount: number): void;
    answer(bet: string, yes: boolean): void;
    cancel(bet: string): void;
}

export const STAKES = [0, 1, 2, 5, 10, 25, 50];

type Join = (
    code: string,
    me: { name: string; look: number },
    on: (m: ServerMsg) => void
) => Connection;

/** Chips and bets as the server keeps them. */
export class Online implements TableExtras {
    stake = new Cell(5);
    chips = new Cell<Record<string, number>>({});
    antes = new Cell(0);
    bets = new Cell<Bet[]>([]);
    place = new Cell("");
    watching = new Cell<Watcher[]>([]);
    wait = new Cell<Wait | null>(null);
    link = new Cell<LinkStatus>("closed");
    /**
     * The server settles while the die is still in the air here, so what it says waits for the event that caused it.
     * Later news waits behind it, or a new bet would give the throw away.
     */
    private pending: { at: GameEvent | null; heard: number; extras: Extras }[] = [];
    private room?: Connection;

    constructor(
        private receive: (m: ServerMsg) => void,
        onStatus: (s: LinkStatus, why?: string) => void = () => {},
        private join: Join = (code, me, on) =>
            onlineRoom(code, me, on, (s, why) => {
                this.link.value = s;
                onStatus(s, why);
            })
    ) {}

    act: Act = {
        name: "extras",
        // The show jumped to the present, so nothing is a secret any more.
        sync: () => {
            const last = this.pending.at(-1);
            this.pending = [];
            if (last) this.show(last.extras, last.heard);
        },
        on: {
            started: e => this.reveal(e),
            died: e => this.reveal(e),
            left: e => this.reveal(e),
            over: e => this.reveal(e),
            reset: e => this.reveal(e)
        }
    };
    /** `heard`: when it came. It may have waited here for the show since then. */
    private show(e: Extras, heard = Date.now()) {
        this.stake.value = e.stake;
        this.chips.value = e.chips;
        this.bets.value = e.bets;
        this.antes.value = e.antes ?? 0;
        this.place.value = e.place ?? "";
        this.watching.value = e.watching ?? [];
        this.wait.value = e.wait ? { for: e.wait.for, until: heard + e.wait.left } : null;
    }
    private reveal(e: GameEvent) {
        const i = this.pending.findIndex(p => p.at === e);
        if (i < 0) return;
        let end = i + 1;
        while (this.pending[end]?.at === null) end++;
        const seen = this.pending.splice(0, end);
        const last = seen.at(-1)!;
        this.show(last.extras, last.heard);
    }
    private hear(m: ServerMsg) {
        if (m.t === "extras") {
            if (this.pending.length)
                this.pending.push({ at: null, heard: Date.now(), extras: m.extras });
            else this.show(m.extras);
            return;
        }
        if (m.t === "welcome" && m.extras) {
            this.pending = [];
            this.show(m.extras);
        }
        if (m.t === "update")
            for (const { at, extras } of m.extras ?? [])
                this.pending.push({ at: m.events[at] ?? null, heard: Date.now(), extras });
        this.receive(m);
    }
    sit(name: string, look: number, code: string) {
        this.room?.close();
        const room: Connection = this.join(code, { name, look }, m => {
            // A table we already left may still have something to say.
            if (this.room === room) this.hear(m);
        });
        this.room = room;
    }
    leave() {
        this.room?.close();
        this.room = undefined;
        this.pending = [];
        this.receive({ t: "welcome", you: "", state: newState() });
        this.show({ stake: 5, chips: {}, bets: [] });
    }
    send = (m: ClientMsg) => this.room?.send(m);
    setStake(n: number) {
        this.send({ t: "stake", amount: n });
    }
    setPlace(id: string) {
        this.send({ t: "place", place: id });
    }
    propose(to: string, amount: number) {
        this.send({ t: "bet", target: to, amount });
    }
    answer(bet: string, yes: boolean) {
        this.send({ t: "answer", bet, yes });
    }
    cancel(bet: string) {
        this.send({ t: "cancel", bet });
    }
}
