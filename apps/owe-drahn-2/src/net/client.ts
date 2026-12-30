import { RoomCore, type Rules } from "./room.ts";
import type { ClientMsg, ServerMsg } from "./protocol.ts";

export interface Connection {
    send(m: ClientMsg): void;
    close(): void;
}
type OnMsg = (m: ServerMsg) => void;
export type LinkStatus = "open" | "retrying" | "closed";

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

/** Rooms are shared by every game on the server, so ours carry a prefix. */
const PREFIX = "od2-",
    TYPE = "od2";

const seatKey = (code: string) => `od2:seat:${PREFIX}${code.toLowerCase()}`;
/** Does this tab still have a seat at that table, say after a reload? */
export const hasSeat = (code: string) => {
    try {
        return !!sessionStorage.getItem(seatKey(code));
    } catch {
        return false;
    }
};
/** Without a configured server: the one on the machine that served the page, so phones in the same wifi find it too. */
const SERVER = import.meta.env.VITE_GAMESERVER_URL ?? `http://${globalThis.location?.hostname}:6969`;

/** A table on the hub game server. See apps/gameserver/README.md for the envelope around our messages. */
export function onlineRoom(
    code: string,
    me: { name: string; look?: number },
    onMsg: OnMsg,
    onStatus: (s: LinkStatus) => void = () => {}
): Connection {
    const roomId = PREFIX + code.toLowerCase(),
        key = seatKey(code);
    // The secret that gives us our seat back. Session storage, so two tabs are two players.
    const seat = {
        get: () => {
            try {
                return sessionStorage.getItem(key);
            } catch {
                return null;
            }
        },
        set: (v: string) => {
            try {
                sessionStorage.setItem(key, v);
            } catch {
                /* private mode */
            }
        },
        drop: () => {
            try {
                sessionStorage.removeItem(key);
            } catch {
                /* private mode */
            }
        }
    };
    let ws: WebSocket | undefined,
        closed = false,
        retry: ReturnType<typeof setTimeout> | undefined,
        tries = 0;
    const raw = (type: string, data?: unknown) => {
        if (ws?.readyState === 1) ws.send(JSON.stringify({ type, data }));
    };
    const join = () =>
        raw("join_room", {
            gameType: "owedrahn2",
            roomId,
            playerName: me.name,
            options: { key: seat.get() ?? "", look: me.look }
        });
    const open = () => {
        ws = new WebSocket(`${SERVER.replace(/^http/, "ws")}/ws?game=owedrahn2`);
        ws.onopen = join;
        ws.onmessage = e => {
            if (closed) return;
            for (const m of JSON.parse(e.data) as {
                type: string;
                success: boolean;
                error?: string;
                data?: any;
            }[]) {
                if (m.type === TYPE) {
                    if (m.data.t === "welcome") {
                        // Without a key we only watch.
                        if (m.data.key) seat.set(m.data.key);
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
    open();
    return {
        send: m => (m.t === "addBot" ? raw("add_bot", {}) : raw(TYPE, m)),
        close: () => {
            closed = true;
            clearTimeout(retry);
            seat.drop();
            raw("leave_room");
            ws?.close();
            onStatus("closed");
        }
    };
}
