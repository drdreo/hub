import { Cell } from "../../cell.ts";
import type { Told } from "./lines.ts";

/** The last thing somebody else changed in the lobby. The server only says what is new, not who did it. */
export const told = new Cell<Told | null>(null);
/** For an act's `signal`. What they claim is not used, only that it was them: the value comes from the server. */
export function hear(from: string, kind: string, me: string | null) {
    if (from !== me && (kind === "stake" || kind === "place")) told.value = { from, about: kind };
}
