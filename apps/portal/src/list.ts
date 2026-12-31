import { GAMES } from "./games.ts";

/** The games as plain links in the page itself: for the moment before the script runs, and for browsers without it. */
export const plainList = () =>
    GAMES.filter(game => game.url)
        .map(game => `<li><a href="${game.url}">${game.name}</a></li>`)
        .join("\n            ");
