import { useEffect, useRef, useState } from "react";
import { useCell } from "../../src/cell.ts";
import type { TableExtras } from "../../src/net/extras.ts";
import type { Director } from "../../src/stage/director.ts";

interface LeaveProps {
    d: Director;
    x: TableExtras;
    door: { leave(): void };
}
/** The way out while a round is on. The lobby has its own. It asks first when leaving costs something. */
export function Leave({ d, x, door }: LeaveProps) {
    const v = useCell(d.view),
        me = useCell(d.me),
        stake = useCell(x.stake),
        bets = useCell(x.bets),
        [asking, setAsking] = useState(false),
        dialog = useRef<HTMLDialogElement>(null);
    const lobby = v.phase === "lobby",
        alive = v.phase === "playing" && !!v.players.find(p => p.id === me)?.lives,
        open = asking && alive,
        mine = bets.filter(b => b.status === "on" && (b.from === me || b.to === me)),
        lost = stake + mine.reduce((n, b) => n + b.amount, 0);
    useEffect(() => {
        if (open) dialog.current?.showModal();
        else {
            dialog.current?.close();
            setAsking(false);
        }
    }, [open]);
    return (
        <>
            {!lobby && (
                <button
                    className="st-leave"
                    aria-label="Leave the table"
                    onClick={() => (alive ? setAsking(true) : door.leave())}>
                    <svg
                        viewBox="0 0 24 24"
                        aria-hidden="true">
                        <path
                            d="M10 4H5v16h5M10 12h10M16 7.5l4.5 4.5-4.5 4.5"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.6"
                        />
                    </svg>
                </button>
            )}
            <dialog
                ref={dialog}
                className="st-sure"
                aria-label="Leave in the middle of a round?"
                onClose={() => setAsking(false)}>
                <p>
                    {lost
                        ? `Leave now and your ${lost} ${lost === 1 ? "chip is" : "chips are"} gone: the stake${
                              mine.length ? " and your bets" : ""
                          }.`
                        : "Leave in the middle of a round?"}
                </p>
                <div>
                    <button
                        autoFocus
                        onClick={() => setAsking(false)}>
                        Stay
                    </button>
                    <button
                        className="go"
                        onClick={() => {
                            setAsking(false);
                            door.leave();
                        }}>
                        Leave
                    </button>
                </div>
            </dialog>
        </>
    );
}
