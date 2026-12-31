import "../../src/fonts/fonts.css";
import { useEffect, useState } from "react";

/** Load Google Fonts by css2 family strings, for takes that are not in the game. Every font-family in the css has a local fallback. */
export function fonts(...families: string[]) {
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = `https://fonts.googleapis.com/css2?${families
        .map(f => `family=${f}`)
        .join("&")}&display=swap`;
    document.head.append(l);
}

export const query = new URLSearchParams(location.search);
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const buzz = (p: number | number[]) => {
    if (!calm()) navigator.vibrate?.(p);
};

/** Small things this browser remembers. Private mode simply forgets. */
export const memory = {
    get(k: string) {
        try {
            return localStorage.getItem(`od2:${k}`);
        } catch {
            return null;
        }
    },
    set(k: string, v: string) {
        try {
            localStorage.setItem(`od2:${k}`, v);
        } catch {
            /* private mode */
        }
    }
};

export const useNow = (ms: number, on = true) => {
    const [n, set] = useState(Date.now);
    useEffect(() => {
        if (!on) return;
        const t = setInterval(() => set(Date.now()), ms);
        return () => clearInterval(t);
    }, [ms, on]);
    return n;
};

/** A phone held upright. The tavern table has its own layout for it. */
export const UPRIGHT = "(max-width: 600px) and (orientation: portrait)";
export const useMedia = (q: string) => {
    const [on, set] = useState(() => matchMedia(q).matches);
    useEffect(() => {
        const m = matchMedia(q),
            f = () => set(m.matches);
        m.addEventListener("change", f);
        return () => m.removeEventListener("change", f);
    }, [q]);
    return on;
};

/** "4, 5 and 6" */
export const list = (xs: (string | number)[]) =>
    xs.length < 2 ? String(xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
export const pick = <T,>(xs: readonly T[], r = Math.random()): T => xs[Math.floor(r * xs.length)]!;
