/** Where the game server is and what it calls us. See apps/gameserver/README.md. */
export const GAME = "owedrahn2";
/** Rooms are shared by every game on the server, so ours carry a prefix. */
export const roomId = (code: string) => `od2-${code.toLowerCase()}`;
/** Without a configured server: the one on the machine that served the page, so phones in the same wifi find it too. */
const SERVER = import.meta.env.VITE_GAMESERVER_URL ?? `http://${globalThis.location?.hostname}:6969`;
export const dial = () => new WebSocket(`${SERVER.replace(/^http/, "ws")}/ws?game=${GAME}`);
/** The server packs several messages into one frame. */
export interface Envelope {
    type: string;
    success: boolean;
    error?: string;
    data?: any;
}
