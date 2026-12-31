import { RoomCore, type Rules } from "./room.ts";
import type { ClientMsg, ServerMsg } from "./protocol.ts";
import { seatAt } from "./seat.ts";
import { dial, GAME, roomId as idOf, type Envelope } from "./server.ts";

export interface Connection {
    send(m: ClientMsg): void;
    close(): void;
}
type OnMsg = (m: ServerMsg) => void;
/** `moved`: another tab of this browser has our seat now. */
export type LinkStatus = "open" | "retrying" | "closed" | "moved";

/** A table that lives in this tab: solo play, labs and the shareable demo. `seed` makes it repeatable. */
export function localRoom(
    name: string,
    onMsg: OnMsg,
    opts: { bots?: number; seed?: number; autoplay?: boolean; rules?: Rules } = {}
): Connection & { room: RoomCore } {
    let timer: ReturnType<typeof setTimeout> | undefined,
        x = opts.seed ?? 0;
    const rng =
        opts.seed === undefined
            ? Math.random
            : () => {
                  x = (x + 0x6d2b79f5) | 0;
                  let t = Math.imul(x ^ (x >>> 15), 1 | x);
                  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
                  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
              };
    const room: RoomCore = new RoomCore(
        {
            now: Date.now,
            rng,
            send: (_to, m) => queueMicrotask(() => onMsg(structuredClone(m))),
            wake: at => {
                clearTimeout(timer);
                if (at !== null) timer = setTimeout(() => room.tick(), Math.max(0, at - Date.now()));
            }
        },
        undefined,
        undefined,
        opts.rules
    );
    room.connect("me", name);
    for (let i = 0; i < (opts.bots ?? 3); i++) room.message("me", { t: "addBot" });
    if (opts.autoplay) {
        room.state.players[0]!.bot = true;
        room.message("me", { t: "ready", ready: true });
    }
    return { room, send: m => room.message("me", m), close: () => clearTimeout(timer) };
}

const TYPE = "od2";

/** A table on the hub game server. See apps/gameserver/README.md for the envelope around our messages. */
export function onlineRoom(
    code: string,
    me: { name: string; look?: number },
    onMsg: OnMsg,
    onStatus: (s: LinkStatus) => void = () => {}
): Connection {
    const roomId = idOf(code),
        seat = seatAt(code);
    let ws: WebSocket | undefined,
        closed = false,
        retry: ReturnType<typeof setTimeout> | undefined,
        tries = 0;
    const raw = (type: string, data?: unknown) => {
        if (ws?.readyState === 1) ws.send(JSON.stringify({ type, data }));
    };
    const join = () =>
        raw("join_room", {
            gameType: GAME,
            roomId,
            playerName: me.name,
            options: { key: seat.key(), look: me.look }
        });
    const open = () => {
        ws = dial();
        ws.onopen = join;
        ws.onmessage = e => {
            if (closed) return;
            seat.seen();
            for (const m of JSON.parse(e.data) as Envelope[]) {
                if (m.type === TYPE) {
                    if (m.data.t === "welcome") {
                        // Without a key we only watch.
                        if (m.data.key) seat.take(m.data.key);
                        else seat.drop();
                    }
                    onMsg(m.data);
                } else if (m.type === "join_room_result") {
                    if (m.success) {
                        tries = 0;
                        onStatus("open");
                    } else onMsg({ t: "error", message: m.error ?? "Could not join." });
                } else if (m.type === "error" || m.type === "add_bot_result") {
                    if (!m.success) onMsg({ t: "error", message: m.error ?? "Something went wrong." });
                }
            }
        };
        ws.onclose = () => {
            if (closed) return;
            onStatus("retrying");
            retry = setTimeout(open, Math.min(8000, 400 * 2 ** tries++) * (0.8 + Math.random() * 0.4));
        };
    };
    /** Without a goodbye: that would give up the seat, and somebody else sits in it now. */
    const deaf = seat.onTaken(() => {
        end();
        onStatus("moved");
    });
    const end = () => {
        closed = true;
        clearTimeout(retry);
        deaf();
        ws?.close();
    };
    seat.take();
    open();
    return {
        send: m => (m.t === "addBot" ? raw("add_bot", {}) : raw(TYPE, m)),
        close: () => {
            if (closed) return;
            seat.drop();
            raw("leave_room");
            end();
            onStatus("closed");
        }
    };
}
