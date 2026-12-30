import { alive, player, type Rng, type State } from "../../src/game/engine.ts";
import { botAction } from "../../src/game/bots.ts";
import { targets, throwTargets, up, type HAction, type House } from "./rules.ts";

/** Bots for the house rules. The habits are read off the solver's tables, with a bit of temper added. */
export function houseBot(h: House, state: State, id: string, rng: Rng): HAction {
    const s = up(state),
        me = player(s, id)!,
        c = s.total,
        n = s.players.length,
        seat = s.players.findIndex(p => p.id === id);
    /** The one with the most lives; among equals the next in line. */
    const fattest = (ids: string[]) => {
        const line = s.players
            .map((_, k) => s.players[(seat + 1 + k) % n]!)
            .filter(p => ids.includes(p.id));
        return line.reduce((a, b) => (b.lives > a.lives ? b : a)).id;
    };
    const aim = () => fattest(targets(s, id).map(p => p.id));

    if (s.ask === "push") {
        const most = Math.max(...alive(s).map(p => p.lives)),
            gain = h.push === "swap" ? most - me.lives : 2;
        const brave =
            c === 10
                ? me.lives <= 2 || gain >= 3 || h.push === "steal"
                : c === 11
                  ? me.lives === 1 || (me.lives === 2 && gain >= 3 && rng() < 0.4)
                  : c <= 13 && me.lives === 1 && gain >= 3 && rng() < 0.4;
        return h.push !== "point" && brave ? { type: "roll", id } : { type: "pass", id };
    }
    if (s.ask === "ghost") {
        // A rich player burns a life at 11+ instead of rolling, so scaring them is no use. The poor have to roll.
        let v = s.players[(seat + 1) % n]!;
        for (let k = 2; v.lives <= 0; k++) v = s.players[(seat + k) % n]!;
        const scared = c + 1 >= (v.lives <= 2 ? 12 : 11);
        return v.lives > 1 && scared && c < 12 && rng() < 0.85
            ? { type: "pass", id }
            : { type: "crank", id };
    }
    if (s.ask === "inherit") {
        const poorest = targets(s, id).reduce((a, b) => (b.lives < a.lives ? b : a));
        return { type: "choose", id, target: poorest.id };
    }
    if (s.ask) return { type: "choose", id, target: aim() };
    const marks = throwTargets(h, s, id);
    if (marks.length) {
        const nerve = me.lives <= 2 ? 12 : 11 + (me.look % 2);
        if (c < nerve) return { type: "roll", id };
        return rng() < (c >= 14 ? 0.65 : 0.85)
            ? { type: "throw", id, target: fattest(marks.map(p => p.id)) }
            : { type: "owe", id };
    }
    return botAction(s, id, rng);
}
