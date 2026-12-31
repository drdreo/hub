import type { Peek } from "./protocol.ts";
import { dial, GAME, roomId, type Envelope } from "./server.ts";

/** A table through the window. */
export interface Seen {
    /** People at it who are really there. 0: it does not exist, or everybody has left. */ count: number;
    /** Who they are and what they are doing. An older server only counts. */ peek?: Peek;
}
/** A round can start or end without anybody coming or going. */
const AGAIN = 8000;

/**
 * Who is at a table, before joining it and for as long as somebody looks. null: the server does not answer.
 * Returns how to stop.
 */
export function watchTable(code: string, tell: (seen: Seen | null) => void, patience = 3000) {
    let over = false,
        there = -1,
        /** The server took us for a new player. */ blind = false,
        again: ReturnType<typeof setTimeout> | undefined;
    const ws = dial(),
        giveUp = setTimeout(() => tell(null), patience),
        send = (type: string, data?: unknown) => ws.send(JSON.stringify({ type, data })),
        // Looking does not take a seat. Never for a table that is not there: that would open it.
        look = () => {
            clearTimeout(again);
            if (blind) return;
            again = setTimeout(look, AGAIN);
            send("join_room", {
                gameType: GAME,
                roomId: roomId(code),
                playerName: "Gast",
                options: { peek: true }
            });
        },
        stop = () => {
            over = true;
            clearTimeout(giveUp);
            clearTimeout(again);
            ws.close();
        };
    ws.onopen = () => send("get_room_list", { gameType: GAME });
    ws.onmessage = e => {
        if (over) return;
        for (const m of JSON.parse(e.data) as Envelope[]) {
            if (m.type === "room_list_update") {
                // It comes again whenever anything changes at any table, also because we looked.
                const rooms = (m.data ?? []) as { roomId: string; playerCount: number }[],
                    now = rooms.find(r => r.roomId === roomId(code))?.playerCount ?? 0;
                if (now === there) continue;
                there = now;
                clearTimeout(giveUp);
                if (now && !blind) look();
                else {
                    clearTimeout(again);
                    tell({ count: now });
                }
            } else if (m.data?.t === "peek") {
                const peek = m.data as Peek;
                const count = peek.players.filter(p => !p.bot && p.connected).length;
                // An empty table closes after a while, but not as long as somebody keeps coming in to look.
                if (!count && !peek.watching.length) clearTimeout(again);
                tell({ count, peek });
            } else if (m.data?.t === "welcome" && !blind) {
                blind = true;
                clearTimeout(again);
                send("leave_room");
                tell({ count: there });
            }
        }
    };
    ws.onclose = () => {
        if (over) return;
        clearTimeout(giveUp);
        clearTimeout(again);
        tell(null);
    };
    return stop;
}
