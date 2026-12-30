import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { LOOKS } from "../../../src/acts/base/index.ts";
import { Cell, useCell } from "../../../src/cell.ts";
import { bustChance, canOwe } from "../../../src/game/engine.ts";
import type { Director } from "../../../src/stage/director.ts";

export interface Caption {
    big: string;
    small?: string;
}
/** What the show tells the controls. The number follows the drama, not the server. */
export class HudState {
    readonly count = new Cell(0);
    readonly caption = new Cell<Caption | null>(null);
    /** 0..1, for skins that hide or heat up. */
    readonly mood = new Cell(0);
    /** The cut: nothing at all, not even buttons. */
    readonly black = new Cell(false);
    private wipe = 0;
    say(c: Caption | null) {
        this.caption.value = c;
        this.wipe++;
    }
    /** Clears a caption unless a newer one took its place. */
    hush(after: Promise<unknown>) {
        const n = this.wipe;
        void after.then(() => n === this.wipe && (this.caption.value = null));
    }
}

const CSS = `
.dh{position:absolute;inset:0;pointer-events:none;color:var(--ink);font:600 16px/1.1 var(--font);--m:0;-webkit-user-select:none;user-select:none}
.dh button{pointer-events:auto;font:inherit;color:inherit;border:0;min-height:56px;padding:0 22px;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:transform .08s,opacity .2s}
.dh button:active:not(:disabled){transform:translateY(3px)}
.dh button:disabled{cursor:default;opacity:.34}
.dh button:focus-visible{outline:3px solid var(--ink);outline-offset:3px}
.dh .who{position:absolute;top:max(12px,env(safe-area-inset-top));left:14px;right:14px;display:flex;gap:6px;justify-content:center}
.dh .who>div{flex:1 1 0;max-width:150px;min-width:0;padding:7px 9px 8px;border-radius:var(--r);transition:opacity .4s,background .2s}
.dh .who b{display:block;font-weight:inherit;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-bottom:6px}
.dh .who i{display:flex;gap:3px}
.dh .who i u{flex:1;height:7px;max-width:15px;border-radius:var(--pip);background:var(--c)}
.dh .who i u.off{background:var(--off)}
.dh .who .dead{opacity:.42;text-decoration:line-through}
.dh .num{position:absolute;font:var(--numfont);font-variant-numeric:tabular-nums}
.dh .do{position:absolute;left:14px;right:14px;bottom:max(18px,env(safe-area-inset-bottom));display:flex;flex-wrap:wrap;gap:10px;justify-content:center}
.dh .do small{display:block;font-size:12px;opacity:.75;font-weight:500;margin-top:3px;letter-spacing:0;text-transform:none}
.dh .cap{position:absolute;left:0;right:0;text-align:center;bottom:104px;padding:0 20px}
.dh .cap small{display:block;font-size:.55em;margin-top:.35em;opacity:.8}
.dh .hint{position:absolute;left:0;right:0;bottom:86px;text-align:center;font-size:14px;opacity:.85}
.dh .err{position:absolute;left:0;right:0;top:40%;text-align:center}
@media (max-width:699px){.dh .many{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}.dh .many>div{padding-top:4px;padding-bottom:5px}.dh .many b{margin-bottom:3px}.dh .many~.num{top:118px}}
@media (min-width:700px){.dh .who{flex-direction:column;left:auto;right:18px;top:16px;width:130px}.dh .who>div{flex:none}.dh .do{bottom:22px;left:22px;right:22px;justify-content:space-between;align-items:flex-end}.dh .do button{flex:0 0 190px !important}.dh .do.picking{justify-content:flex-end}.dh .do.picking .go{margin-right:auto}.dh .do.picking .pick{flex-basis:120px !important}.dh .cap{bottom:28px !important;padding:0 230px}.dh .hint{left:auto;right:22px;width:190px;bottom:100px !important}}
`;

export interface Skin {
    css: string;
    /** Words on the controls. */
    owe: string;
    hint: string;
    /** Hide the flat number because the world shows it better. */
    number?: boolean;
}

export const makeHud = (hud: HudState, skin: Skin) => (d: Director, el: HTMLElement) => {
    let turned = false;
    addEventListener("keydown", e => {
        const key = { r: "roll", " ": "roll", o: "owe" }[e.key.toLowerCase()];
        if (key && !e.repeat) {
            e.preventDefault();
            el.querySelector<HTMLButtonElement>(`[data-act="${key}"]:not(:disabled)`)?.click();
        }
    });
    const Num = () => {
        const n = useCell(hud.count);
        return (
            <div className={`num ${n > 15 ? "over" : n >= 10 ? "hot" : ""}`}>
                <span key={n}>{n}</span>
            </div>
        );
    };
    const Cap = () => {
        const c = useCell(hud.caption);
        return c ? (
            <div
                className="cap"
                key={c.big}
                role="status">
                {c.big}
                {c.small && <small>{c.small}</small>}
            </div>
        ) : null;
    };
    const Mood = ({ children }: { children: React.ReactNode }) => {
        const m = useCell(hud.mood),
            black = useCell(hud.black);
        return (
            <div
                className={`dh ${m > 0.4 ? "deep" : ""} ${black ? "black" : ""}`}
                style={{ "--m": m.toFixed(2) } as React.CSSProperties}>
                {children}
                {black && <div style={{ position: "absolute", inset: 0, background: "#000" }} />}
            </div>
        );
    };
    const Hud = () => {
        const v = useCell(d.view),
            me = useCell(d.me) ?? "",
            err = useCell(d.error),
            said = useCell(hud.caption),
            // One press per decision: a second tap must not become the next move.
            [sent, setSent] = useState(false),
            mine = v.turn === me && !v.busy && !sent,
            I = v.players.find(p => p.id === me),
            may = mine && canOwe(v, me);
        useEffect(() => {
            setSent(false);
        }, [v.busy, v.turn, v.choosing, v.rolls, err]);
        const go = (m: Parameters<Director["send"]>[0]) => {
            setSent(true);
            d.send(m);
        };
        if (may) setTimeout(() => (turned = true), 9000);
        return (
            <Mood>
                <style>{CSS + skin.css}</style>
                <div className={`who ${v.players.length > 5 ? "many" : ""}`}>
                    {v.players.map(p => (
                        <div
                            key={p.id}
                            className={`${v.turn === p.id ? "on" : ""} ${p.lives ? "" : "dead"}`}
                            style={{ "--c": LOOKS[p.look] } as React.CSSProperties}>
                            <b>{p.name}</b>
                            <i aria-label={`${p.lives} lives`}>
                                {[0, 1, 2, 3, 4, 5].map(i => (
                                    <u
                                        key={i}
                                        className={i < p.lives ? "" : "off"}
                                    />
                                ))}
                            </i>
                        </div>
                    ))}
                </div>
                {skin.number !== false && v.phase === "playing" && <Num />}
                <Cap />
                {err && <div className="err">{err}</div>}
                {may && !turned && !said && <div className="hint">{skin.hint}</div>}
                <div className={`do ${v.choosing && mine ? "picking" : ""}`}>
                    {v.phase === "lobby" && (
                        <button
                            className="go"
                            data-act="ready"
                            onClick={() => d.send({ t: "ready", ready: !I?.ready })}>
                            {I?.ready ? "Waiting for the others" : "Ready"}
                        </button>
                    )}
                    {v.phase === "playing" && (
                        <>
                            <button
                                className="go"
                                data-act="roll"
                                disabled={!mine}
                                onClick={() => go({ t: "roll" })}>
                                Roll
                                <small>
                                    {bustChance(v.total)
                                        ? `${Math.round(bustChance(v.total) * 100)}% dead`
                                        : "safe"}
                                </small>
                            </button>
                            {v.choosing && mine ? (
                                v.players
                                    .filter(p => p.lives && p.id !== me)
                                    .map(p => (
                                        <button
                                            key={p.id}
                                            className="pick"
                                            data-act="choose"
                                            style={{ "--c": LOOKS[p.look] } as React.CSSProperties}
                                            onClick={() => go({ t: "choose", target: p.id })}>
                                            {p.name}
                                            <small>goes next</small>
                                        </button>
                                    ))
                            ) : (
                                <button
                                    className="owe"
                                    data-act="owe"
                                    disabled={!may}
                                    onClick={() => go({ t: "owe" })}>
                                    {skin.owe}
                                    <small>
                                        {I && I.lives === 1 && v.total >= 10
                                            ? "not your last life"
                                            : "costs a life"}
                                    </small>
                                </button>
                            )}
                        </>
                    )}
                </div>
            </Mood>
        );
    };
    createRoot(el).render(<Hud />);
};
