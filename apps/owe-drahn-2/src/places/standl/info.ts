import type { PlaceInfo } from "../place.ts";

export const standl: PlaceInfo = {
    id: "standl",
    name: "Würstelstand",
    line: "Three in the morning, one sausage left.",
    // A Käsekrainer on a plastic fork, with too much mustard.
    sign: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="#1a1210" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"><path d="M43 60h14v36H43z" fill="#fffaf0"/><path d="M26 10h11v24h7.500V10h11v24H63V10h11v40c0 12-9 17-24 17S26 62 26 50z" fill="#fffaf0"/><path d="M5 30l9 7M95 30l-9 7" stroke-width="13"/><path d="M18 42q32 17 64 0" stroke-width="35"/><path d="M5 30l9 7M95 30l-9 7" stroke="#8e2f12" stroke-width="5"/><path d="M18 42q32 17 64 0" stroke="#c04a20" stroke-width="26"/><path d="M17 43l8-6 5 15 9-13 6 16 10-16 6 16 9-15 5 11 8-9" stroke-width="12"/><path d="M17 43l8-6 5 15 9-13 6 16 10-16 6 16 9-15 5 11 8-9" stroke="#f7c325" stroke-width="5.500"/></svg>`,
    colours: {
        page: "#b3c3c9",
        pale: "#eaf1ee",
        ink: "#14191c",
        hot: "#b3150f",
        count: "#ffcf33",
        danger: "#ff5236"
    },
    load: () => import("./index.ts")
};
