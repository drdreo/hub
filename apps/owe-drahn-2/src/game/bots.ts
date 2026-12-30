import { alive, canOwe, player, type Action, type Rng, type State } from "./engine.ts";

export const BOT_NAMES = [
    "Resi",
    "Sepp",
    "Vroni",
    "Franzl",
    "Mitzi",
    "Poldi",
    "Burgi",
    "Hias",
    "Kreszenz",
    "Alois",
    "Stasi",
    "Xaver",
    "Rosl",
    "Schorsch",
    "Leni",
    "Ignaz",
    "Walli",
    "Kaspar",
    "Nannerl",
    "Vinzenz",
    "Fanny",
    "Korbinian",
    "Gretl",
    "Lois",
    "Zita",
    "Wendelin",
    "Hanni",
    "Quirin",
    "Moidl"
];

/** Each bot has a nerve: the count from which it would rather burn a life than roll. */
export function botAction(s: State, id: string, rng: Rng): Action {
    const me = player(s, id)!;
    if (s.choosing) {
        const others = alive(s).filter(p => p.id !== id);
        if (rng() < 0.55 && others.length) {
            const victim = others.reduce((a, b) => (b.lives > a.lives ? b : a));
            return { type: "choose", id, target: victim.id };
        }
        return { type: "roll", id };
    }
    const nerve = 11 + (me.look % 3) + (me.lives <= 2 ? 1 : 0);
    return canOwe(s, id) && s.total >= nerve ? { type: "owe", id } : { type: "roll", id };
}
