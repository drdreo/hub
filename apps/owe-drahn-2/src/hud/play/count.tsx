import { useLayoutEffect, useRef } from "react";
import { LIMIT } from "../../game/engine.ts";
import { Kills } from "./bits.tsx";
import { hot, kills, list } from "./rules.ts";

const W = 128,
    H = 116;
/** A mat somebody has been at with pinking shears: as many teeth as fit, the same all the way round. */
const TEETH = (() => {
    const pts: string[] = [],
        n = 30,
        a = W / 2 - 1,
        b = H / 2 - 1;
    for (let i = 0; i < n * 2; i++) {
        const t = (i / (n * 2)) * Math.PI * 2,
            [c, s] = [Math.cos(t), Math.sin(t)],
            // Between a circle and a square, like the mat itself.
            r = (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** (-1 / 5),
            k = i % 2 ? 0.875 : 1;
        pts.push(`${(W / 2 + a * r * c * k).toFixed(1)},${(H / 2 + b * r * s * k).toFixed(1)}`);
    }
    return pts.join(" ");
})();

/** The count, printed on a beer mat. It moves together with the ring on the table. */
export function Count({ n, live }: { n: number; live: boolean }) {
    const danger = live && hot(n),
        dice = danger ? kills(n) : [],
        figure = useRef<SVGGElement>(null),
        was = useRef(n);
    useLayoutEffect(() => {
        const up = n > was.current;
        was.current = n;
        if (!up || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        figure.current?.animate([{ transform: "scale(1.16)" }, { transform: "none" }], {
            duration: 170,
            easing: "cubic-bezier(.2,.8,.3,1)"
        });
    }, [n]);
    return (
        <div
            className={`pl-count ${danger ? "hot" : ""}`}
            role="img"
            aria-label={`The count is ${n} of ${LIMIT}.${
                dice.length ? ` ${list(dice)} ${dice.length > 1 ? "kill" : "kills"}.` : ""
            }`}>
            <svg
                viewBox={`0 0 ${W} ${H}`}
                aria-hidden="true">
                {danger ? (
                    <polygon
                        points={TEETH}
                        className="mat"
                    />
                ) : (
                    <>
                        <rect
                            x="3"
                            y="3"
                            width={W - 6}
                            height={H - 6}
                            rx="13"
                            className="mat"
                        />
                        <rect
                            x="8.5"
                            y="8.5"
                            width={W - 17}
                            height={H - 17}
                            rx="8.5"
                            className="line"
                        />
                    </>
                )}
                <g
                    ref={figure}
                    className="figure">
                    <text
                        x={n > 9 ? W / 2 / 0.85 - 2 : W / 2}
                        y={H / 2 + (danger ? 39 : 43)}
                        transform={n > 9 ? "scale(.85 1)" : undefined}>
                        {n}
                    </text>
                </g>
            </svg>
            {danger && <Kills dice={dice} />}
        </div>
    );
}
