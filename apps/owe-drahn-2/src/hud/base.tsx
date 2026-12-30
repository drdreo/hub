import { createRoot } from "react-dom/client";
import { useCell } from "../cell.ts";
import { bustChance, canOwe } from "../game/engine.ts";
import type { Director } from "../stage/director.ts";

const css = `.bh{position:absolute;inset:0;pointer-events:none;font:600 15px system-ui;color:#fff}.bh button{pointer-events:auto;font:inherit;min-height:48px;padding:0 20px;border:0;border-radius:12px;background:#fff;color:#111}.bh button:disabled{opacity:.3}
.bh .b{position:absolute;bottom:20px;left:0;right:0;display:flex;gap:10px;justify-content:center;flex-wrap:wrap}.bh .n{position:absolute;top:12px;left:16px;font-size:64px;line-height:1}.bh .p{position:absolute;top:12px;right:16px;text-align:right}`;

/** Plain controls so every lab is playable. The real HUD is a specialist's job. */
export function baseHud(d: Director, el: HTMLElement) {
    const Hud = () => {
        const v = useCell(d.view),
            me = useCell(d.me) ?? "",
            mine = v.turn === me && !v.busy,
            I = v.players.find(p => p.id === me);
        return (
            <div className="bh">
                <style>{css}</style>
                <div className="n">{v.total}</div>
                <div className="p">
                    {v.players.map(p => (
                        <div
                            key={p.id}
                            style={{ opacity: p.lives ? 1 : 0.35 }}>
                            {v.turn === p.id ? "▸ " : ""}
                            {p.name} {p.lives}
                        </div>
                    ))}
                </div>
                <div className="b">
                    {v.phase === "lobby" ? (
                        <button
                            data-act="ready"
                            onClick={() => d.send({ t: "ready", ready: !I?.ready })}>
                            {I?.ready ? "Waiting" : "Ready"}
                        </button>
                    ) : (
                        v.phase === "playing" && (
                            <>
                                <button
                                    disabled={!mine}
                                    data-act="roll"
                                    onClick={() => d.send({ t: "roll" })}>
                                    Roll ({Math.round(bustChance(v.total) * 100)}% bust)
                                </button>
                                <button
                                    disabled={!mine || !canOwe(v, me)}
                                    data-act="owe"
                                    onClick={() => d.send({ t: "owe" })}>
                                    Owe drahn
                                </button>
                                {mine &&
                                    v.choosing &&
                                    v.players
                                        .filter(p => p.lives && p.id !== me)
                                        .map(p => (
                                            <button
                                                key={p.id}
                                                data-act="choose"
                                                onClick={() => d.send({ t: "choose", target: p.id })}>
                                                → {p.name}
                                            </button>
                                        ))}
                            </>
                        )
                    )}
                </div>
            </div>
        );
    };
    createRoot(el).render(<Hud />);
}
