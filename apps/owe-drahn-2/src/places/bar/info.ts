import type { PlaceInfo } from "../place.ts";

export const bar: PlaceInfo = {
    id: "bar",
    name: "Bar",
    line: "Twelve seats, no windows. The barkeeper has seen worse than you.",
    sign: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" stroke="#1a1210" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"><path d="M30 4h40l26 26v40L70 96H30L4 70V30z" fill="#f3a93b"/><path d="M50 50v30" fill="none"/><path d="M31 84c2-5 9-6 19-6s17 1 19 6z" fill="#fff6e2"/><path d="M14 27h72c-3 17-17 26-36 26S17 44 14 27z" fill="#fff6e2"/><path d="M22 35h56c-6 9-16 12.500-28 12.500S28 44 22 35z" fill="#a9cbb0" stroke="none"/><path d="M80 10 42 37" fill="none" stroke-width="4"/><ellipse cx="50" cy="31" rx="10" ry="8" transform="rotate(-35 50 31)" fill="#5f8a2e" stroke-width="4"/><circle cx="55" cy="27.500" r="3" fill="#d8301f" stroke="none"/></svg>`,
    colours: {
        page: "#8db49b",
        pale: "#dcebdc",
        ink: "#0d1f18",
        hot: "#7a1022",
        count: "#ffc56b",
        danger: "#ff6a45"
    },
    load: () => import("./index.ts")
};
