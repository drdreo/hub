import { createRoot } from "react-dom/client";
import { useCell } from "../../src/cell.ts";
import { bustChance, canOwe, LIMIT, OWE_MIN, type Player } from "../../src/game/engine.ts";
import type { Director } from "../../src/stage/director.ts";
import { LOOKS } from "../../src/acts/base/index.ts";
import { targets, throwTargets, up, type HAction } from "./rules.ts";
import { INK, PAPER, RED, shout } from "./show.ts";
import type { Take } from "./takes.ts";

const css = `
.rh{position:absolute;inset:0;pointer-events:none;color:${INK};font:500 17px/1.3 "Zilla Slab",Rockwell,Georgia,serif;display:flex;flex-direction:column;padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(14px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
.rh *{box-sizing:border-box}
.rh .top{display:grid;grid-template-columns:minmax(0,330px) auto;justify-content:space-between;align-items:start;gap:10px}
.rh .rule{background:${PAPER};padding:10px 14px 11px;border-radius:4px}
.rh .rule b{display:block;font:400 19px/1.15 "Alfa Slab One",Rockwell,serif;margin-bottom:4px;color:${RED}}
.rh ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.rh li{background:${PAPER};border-radius:4px;padding:5px 10px 6px;display:grid;grid-template-columns:auto 84px auto;gap:9px;align-items:center;border-left:9px solid var(--c)}
.rh li.on{background:${INK};color:${PAPER}}
.rh li.dead{opacity:.62}.rh li.dead .nm{text-decoration:line-through}
.rh li.dead.on{opacity:1}
.rh .nm{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rh .lv{display:flex;gap:3px}.rh .lv i{width:9px;height:15px;border-radius:2px;background:currentColor}.rh .lv i.no{opacity:.18}
.rh .n{font:400 17px/1 "Alfa Slab One",Rockwell,serif;min-width:12px;text-align:right}
.rh .mid{position:absolute;top:max(12px,env(safe-area-inset-top));left:352px;right:214px;text-align:center;z-index:1}
.rh .mid span{display:inline-block;background:${RED};color:${PAPER};font:400 clamp(19px,2.4vw,26px)/1.15 "Alfa Slab One",Rockwell,serif;padding:10px 18px 12px;border-radius:4px;animation:rh .18s ease-out}
@keyframes rh{from{transform:scale(.8)}to{transform:none}}
@media(prefers-reduced-motion:reduce){.rh .mid span{animation:none}}
.rh .bot{margin-top:auto;align-self:center;width:min(100%,640px);display:grid;gap:8px}
.rh .bar{display:grid;grid-template-columns:auto 1fr;gap:12px;align-items:center;background:${PAPER};border-radius:4px;padding:8px 14px}
.rh .cnt{font:400 46px/1 "Alfa Slab One",Rockwell,serif;min-width:62px;text-align:center}
.rh .cnt.hot{color:${RED}}
.rh .tr{display:flex;gap:3px;height:16px}.rh .tr i{flex:1;background:#1d171122;border-radius:2px}.rh .tr i.z{background:#c8321f33}.rh .tr i.f{background:${INK}}.rh .tr i.f.z{background:${RED}}
.rh .ask{margin-top:5px;min-height:22px}
.rh .btns{display:flex;flex-wrap:wrap;gap:8px;min-height:56px}
.rh button{pointer-events:auto;cursor:pointer;flex:1 1 120px;min-height:56px;padding:6px 12px;border:0;border-radius:4px;background:${PAPER};color:${INK};font:700 18px/1.15 "Zilla Slab",Rockwell,serif;box-shadow:0 4px 0 #0007;touch-action:manipulation}
.rh button small{display:block;font-weight:500;font-size:14px}
.rh button.go{background:#ffc02e}.rh button.hot{background:${RED};color:${PAPER}}
.rh button:active{transform:translateY(3px);box-shadow:0 1px 0 #0007}
.rh button:disabled{opacity:.4;cursor:default;box-shadow:none}
.rh button:focus-visible{outline:3px solid #fff;outline-offset:2px}
@media(max-width:760px){.rh .mid{position:static;margin-top:10px}}
@media(max-width:620px){.rh{font-size:16px}.rh .top{grid-template-columns:minmax(0,1fr)}.rh ul{grid-template-columns:repeat(2,minmax(0,1fr))}.rh li{grid-template-columns:minmax(0,1fr) auto;gap:6px;padding:5px 8px 6px;border-left-width:7px}.rh .n{display:none}.rh .lv i{width:7px}.rh button{flex-basis:104px}}
@media(max-height:520px){.rh .rule{font-size:15px}}
`;
const pct = (x: number) => `${Math.round(x * 100)}%`;

export const houseHud = (take: Take, act: (a: HAction) => void) => (d: Director, el: HTMLElement) => {
    const Hud = () => {
        const v = up(useCell(d.view)),
            busy = useCell(d.view).busy,
            me = useCell(d.me) ?? "",
            loud = useCell(shout),
            I = v.players.find(p => p.id === me),
            on = v.players.find(p => p.id === v.turn),
            mine = v.phase === "playing" && v.turn === me && !busy,
            h = take.house,
            die = bustChance(v.total);
        const others = targets(v, me),
            /** Whoever moves after me among the living: the ghost's prey. */
            prey = v.players
                .map(
                    (_, k) =>
                        v.players[(v.players.findIndex(p => p.id === me) + 1 + k) % v.players.length]!
                )
                .find(p => p.lives > 0 && p.id !== me);
        const point = (verb: string, note: (p: Player) => string) =>
            others.map(p => (
                <button
                    key={p.id}
                    className="go"
                    data-act="choose"
                    onClick={() => act({ type: "choose", id: me, target: p.id })}>
                    {verb} {p.name}
                    <small>{note(p)}</small>
                </button>
            ));
        const has = (p: Player) => `${p.lives} ${p.lives === 1 ? "life" : "lives"}`;

        let ask = "",
            buttons: React.ReactNode = null;
        if (v.phase === "lobby") {
            ask = "Six lives each. Over 15 and you're dead. Last one alive wins.";
            buttons = (
                <button
                    className="go"
                    data-act="ready"
                    onClick={() => d.send({ t: "ready", ready: !I?.ready })}>
                    {I?.ready ? "Waiting for the others" : "I'm in"}
                </button>
            );
        } else if (v.phase === "over")
            ask = `${
                v.winner === me ? "You win" : `${v.players.find(p => p.id === v.winner)?.name} wins`
            }. Next round in a moment.`;
        else if (!mine)
            ask =
                busy || !on
                    ? ""
                    : v.ask === "ghost"
                      ? `${on.name}'s ghost is thinking`
                      : v.ask === "push"
                        ? `${on.name} is tempted to roll again`
                        : `${on.name}'s turn`;
        else if (v.ask === "push") {
            ask = `You made it to ${v.total}. Leave it there, or roll again${
                h.push === "swap" ? " to swap lives" : ""
            }?`;
            buttons = (
                <>
                    <button
                        className="hot"
                        data-act="roll"
                        data-do="push"
                        onClick={() => act({ type: "roll", id: me })}>
                        Roll again
                        <small>{pct(die)} you die</small>
                    </button>
                    <button
                        data-act="owe"
                        data-do="pass"
                        onClick={() => act({ type: "pass", id: me })}>
                        Leave it
                        <small>{prey?.name} is next</small>
                    </button>
                </>
            );
        } else if (v.ask === "ghost") {
            ask = `You're dead, but ${prey?.name} is next. If they die now, you're back.`;
            buttons = (
                <>
                    <button
                        className="hot"
                        data-act="roll"
                        data-do="crank"
                        onClick={() => act({ type: "crank", id: me })}>
                        Crank it to {v.total + 1}
                        <small>a roll kills {pct(bustChance(v.total + 1))}</small>
                    </button>
                    <button
                        data-act="owe"
                        data-do="pass"
                        onClick={() => act({ type: "pass", id: me })}>
                        Leave it at {v.total}
                        <small>a roll kills {pct(die)}</small>
                    </button>
                </>
            );
        } else if (v.ask === "swap") {
            ask = `You survived with ${I ? has(I) : ""}. Swap with whom?`;
            buttons = point("Swap with", has);
        } else if (v.ask === "steal") {
            ask = "You survived. Steal a life from whom?";
            buttons = point("Rob", has);
        } else if (v.ask === "point") {
            ask = `You survived. Who plays on at ${v.total}?`;
            buttons = point("You,", has);
        } else if (v.ask === "haunt") {
            ask = "You're dead. If the one you haunt dies too, you're back.";
            buttons = point("Haunt", has);
        } else if (v.ask === "inherit") {
            ask = `Your last words: who plays on at ${v.total}?`;
            buttons = point("You,", has);
        } else {
            const marks = throwTargets(h, v, me);
            ask = v.choosing
                ? "It's back at 0. Roll, or hand it over?"
                : v.total < OWE_MIN
                  ? "Your turn. Nothing can happen to you yet."
                  : (I?.lives ?? 0) < 2
                    ? "Your last life. You have to roll."
                    : marks.length
                      ? "Risk it, turn it down, or throw it at someone. Both cost a life."
                      : "Risk it, or burn a life to turn it down.";
            buttons = (
                <>
                    <button
                        className="go"
                        data-act="roll"
                        onClick={() => d.send({ t: "roll" })}>
                        Roll<small>{die ? `${pct(die)} you die` : "safe"}</small>
                    </button>
                    {canOwe(v, me) && (
                        <button
                            data-act="owe"
                            onClick={() => act({ type: "owe", id: me })}>
                            Owe drahn
                            <small>burn a life</small>
                        </button>
                    )}
                    {marks.map(p => (
                        <button
                            key={p.id}
                            className="hot"
                            data-do="throw"
                            onClick={() => act({ type: "throw", id: me, target: p.id })}>
                            {v.total} at {p.name}
                            <small>{has(p)}</small>
                        </button>
                    ))}
                    {v.choosing && point("You,", has)}
                </>
            );
        }
        return (
            <div className="rh">
                <style>{css}</style>
                <div className="top">
                    <div className="rule">
                        <b>{take.name}</b>
                        {take.line}
                    </div>
                    <ul>
                        {v.players.map(p => (
                            <li
                                key={p.id}
                                className={`${v.turn === p.id ? "on" : ""} ${p.lives ? "" : "dead"}`}
                                style={{ "--c": LOOKS[p.look] } as React.CSSProperties}>
                                <span className="nm">{p.id === me ? "You" : p.name}</span>
                                <span
                                    className="lv"
                                    aria-label={has(p)}>
                                    {Array.from({ length: 6 }, (_, i) => (
                                        <i
                                            key={i}
                                            className={i < p.lives ? "" : "no"}
                                        />
                                    ))}
                                </span>
                                <span className="n">{p.lives}</span>
                            </li>
                        ))}
                    </ul>
                </div>
                <div
                    className="mid"
                    aria-live="polite">
                    {loud && <span key={loud.n}>{loud.text}</span>}
                </div>
                <div className="bot">
                    <div className="bar">
                        <div className={`cnt ${v.total >= OWE_MIN ? "hot" : ""}`}>{v.total}</div>
                        <div>
                            <div className="tr">
                                {Array.from({ length: LIMIT }, (_, i) => (
                                    <i
                                        key={i}
                                        className={`${i < v.total ? "f" : ""} ${
                                            i >= OWE_MIN - 1 ? "z" : ""
                                        }`}
                                    />
                                ))}
                            </div>
                            <div className="ask">{ask}</div>
                        </div>
                    </div>
                    <div className="btns">{buttons}</div>
                </div>
            </div>
        );
    };
    createRoot(el).render(<Hud />);
};
