import type { Peek } from "./protocol.ts";
import { dial, GAME, roomId, type Envelope } from "./server.ts";

/**
 * Who sits at a table, for somebody who has the link and has not joined. Nobody there notices, and it takes no seat.
 * "nobody": no such table. null: the server does not answer, or is too old to say.
 *
 * One look per call. Every look makes the server send its room list to everybody, so do not look again because of
 * that list, only when the number of players in it has changed.
 */
export function peekTable(code: string, patience = 3000): Promise<Peek | "nobody" | null> {
    return new Promise(done => {
        const ws = dial(),
            id = roomId(code),
            say = (type: string, data?: unknown) => ws.send(JSON.stringify({ type, data })),
            end = (p: Peek | "nobody" | null) => {
                clearTimeout(giveUp);
                ws.onclose = ws.onmessage = null;
                ws.close();
                done(p);
            },
            giveUp = setTimeout(() => end(null), patience);
        let asked = false;
        // Joining makes a table that is not there yet, so ask for the list first.
        ws.onopen = () => say("get_room_list", { gameType: GAME });
        ws.onclose = () => end(null);
        ws.onmessage = e => {
            for (const m of JSON.parse(e.data) as Envelope[]) {
                if (m.type === "room_list_update" && !asked) {
                    asked = true;
                    if (!((m.data ?? []) as { roomId: string }[]).some(r => r.roomId === id))
                        return end("nobody");
                    say("join_room", {
                        gameType: GAME,
                        roomId: id,
                        playerName: "?",
                        options: { peek: true }
                    });
                } else if (m.type === "od2" && m.data.t === "peek") return end(m.data as Peek);
                else if (m.type === "od2" && m.data.t === "welcome") {
                    // A server from before this existed gave us a seat. Give it back.
                    say("leave_room");
                    return end(null);
                }
            }
        };
    });
}
