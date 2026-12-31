/**
 * The games the page shows. Only outside of production there are switches for tests:
 *   ?many=30   fills the list with obvious test entries, to see how the page behaves when it grows
 *   ?local     opens stand-in pages instead of the live games, which are small. Use it while developing
 */
import { GAMES, type Game, type Kind, type Mood } from "./games";

const testing = import.meta.env.MODE !== "production";
export const query = new URLSearchParams(testing ? location.search : "");

function testGames(total: number): Game[] {
    const kinds: Kind[] = ["Dice", "Story", "Slot", "Cards", "Board", "Arcade"];
    const moods: Mood[] = ["loud", "cosy", "clever", "quick"];
    const colours = ["#7a2f2a", "#24506b", "#5b6b2a", "#6b3f6b", "#a8641f", "#2f6b5a", "#39406b"];
    return Array.from({ length: Math.max(0, total - GAMES.length) }, (_, i) => {
        const n = i + GAMES.length + 1;
        return {
            slug: `test-${n}`,
            name: `Test ${n}`,
            line: "A stand-in to see the page with many games.",
            url: `/stub/index.html?g=test&n=${n}`,
            players: [1 + (i % 3), [1, 2, 4, 6, 8, 30][i % 6]!].sort((a, b) => a - b) as [
                number,
                number
            ],
            minutes: [
                [1, 5],
                [5, 15],
                [15, 30],
                [30, 60]
            ][i % 4] as [number, number],
            kind: kinds[i % kinds.length]!,
            moods: [moods[i % 4]!, moods[(i * 3 + 1) % 4]!],
            landing: colours[i % colours.length]!
        };
    });
}

const local = testing && query.has("local");
export const games: Game[] = [
    ...GAMES.map(game =>
        local && game.url ? { ...game, url: `/stub/index.html?g=${game.slug}` } : game
    ),
    ...(testing ? testGames(Number(query.get("many") ?? 0)) : [])
];
