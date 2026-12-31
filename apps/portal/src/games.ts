/** Every game of the portal. A new game is one entry here. Label, hole and scene are made from it. */
export interface Game {
    slug: string;
    name: string;
    /** One line in plain words: what you do in this game. */
    line: string;
    /** Real address. null = not playable yet, shown as "coming". */
    url: string | null;
    /** Fewest and most players. null = no real limit. */
    players: [number, number | null];
    /** Rough length of a round in minutes. */
    minutes: [number, number];
    kind: Kind;
    moods: Mood[];
    /** Colour of the first paint of the real page. The dive ends on it, so that the handover has no flash. */
    landing: string;
}
export type Kind = "Dice" | "Story" | "Slot" | "Cards" | "Board" | "Arcade";
export type Mood = "loud" | "cosy" | "clever" | "quick";

export const GAMES: Game[] = [
    {
        slug: "owe-drahn",
        name: "Owe Drahn",
        line: "One die, one count. Go over 15 and you're out.",
        url: "https://owe-drahn.drdreo.com/",
        players: [2, null],
        minutes: [5, 15],
        kind: "Dice",
        moods: ["loud", "quick"],
        landing: "#1e1f28"
    },
    {
        slug: "tell-it",
        name: "Tell It",
        line: "Write a story together. You only see the last line.",
        url: "https://tell-it.drdreo.com/",
        players: [2, 30],
        minutes: [10, 30],
        kind: "Story",
        moods: ["cosy", "clever"],
        landing: "#0f1014"
    },
    {
        slug: "kcdice",
        name: "KCDice",
        line: "Medieval tavern dice. Bank your points or push your luck.",
        url: "https://kcdice.drdreo.com/",
        players: [1, 2],
        minutes: [10, 20],
        kind: "Dice",
        moods: ["clever", "cosy"],
        landing: "#2a2a22"
    },
    {
        slug: "electro",
        name: "Electro Ultraways",
        line: "A slot machine full of circuits. No money, just sparks.",
        url: "https://slot.drdreo.com/",
        players: [1, 1],
        minutes: [1, 5],
        kind: "Slot",
        moods: ["quick"],
        landing: "#282c34"
    },
    {
        slug: "owe-drahn-2",
        name: "Owe Drahn 2",
        line: "The same die, now in 3D and in the middle of Vienna.",
        url: null,
        players: [2, 30],
        minutes: [5, 15],
        kind: "Dice",
        moods: ["loud", "quick"],
        landing: "#16201c"
    }
];

/** Players and length as people say them. */
export const playersText = ({ players: [min, max] }: Game) =>
    max === null ? `${min} or more` : min === max ? `${min}` : `${min} to ${max}`;
export const minutesText = ({ minutes: [min, max] }: Game) => `${min} to ${max} min`;

export interface Wish {
    players?: number;
    /** Time you have, in minutes. */
    minutes?: number;
    kind?: Kind;
    mood?: Mood;
    text?: string;
}
export const matches = (game: Game, wish: Wish) =>
    (wish.players === undefined ||
        (game.players[0] <= wish.players && (game.players[1] ?? Infinity) >= wish.players)) &&
    (wish.minutes === undefined || game.minutes[0] <= wish.minutes) &&
    (wish.kind === undefined || game.kind === wish.kind) &&
    (wish.mood === undefined || game.moods.includes(wish.mood)) &&
    (!wish.text ||
        `${game.name} ${game.line} ${game.kind}`.toLowerCase().includes(wish.text.toLowerCase()));

/**
 * One wish more or less. The wishes stand in the order in which they were made: when no game fits, the oldest of the
 * others is given up, so there is always a game. undefined = no game fits this wish at all.
 */
export function change<K extends keyof Wish>(
    games: Game[],
    wish: Wish,
    key: K,
    value: Wish[K] | undefined
): Wish | undefined {
    const next = { ...wish };
    delete next[key];
    if (value === undefined || value === "") return next;
    if (!games.some(game => matches(game, { [key]: value }))) return undefined;
    const others = Object.keys(next) as (keyof Wish)[];
    next[key] = value;
    for (const oldest of others) {
        if (games.some(game => matches(game, next))) break;
        delete next[oldest];
    }
    return next;
}
