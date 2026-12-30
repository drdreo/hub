import { runLab, takeId } from "../../src/labs/lab.ts";
import { Cast, type Body, type Take } from "./cast.ts";
import { perchten } from "./take-a.ts";
import { kegelclub } from "./take-b.ts";
import { kasperltheater } from "./take-c.ts";

document.head.insertAdjacentHTML(
    "beforeend",
    `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Grenze+Gotisch:wght@800&family=Titan+One&family=Chango&display=swap">
    <style>
        /* The figures carry names and lives themselves, so the list of the plain HUD goes. */
        .bh .p { display: none }
        .bh .b { flex-wrap: wrap; padding: 0 8px }
    </style>`
);
const takes: Record<string, () => Take<any>> = { a: perchten, b: kegelclub, c: kasperltheater };
const cast = new Cast<Body>((takes[takeId()] ?? perchten)());
const lab = runLab({ seats: cast.act() });
/** Everything another prototype needs: fig.react(playerId, "laugh", aboutPlayerId?) */
(window as any).fig = {
    react: cast.react,
    lookAt: cast.lookAt,
    lineup: cast.lineup.bind(cast),
    cast,
    lab
};
