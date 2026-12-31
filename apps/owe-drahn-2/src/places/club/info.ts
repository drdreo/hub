import type { PlaceInfo } from "../place.ts";

export const club: PlaceInfo = {
    id: "club",
    name: "Club",
    line: "Under the railway arch. The neighbours have given up.",
    sign: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g fill="none" stroke="#1a1210" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="12" width="88" height="78" rx="8" fill="#b9b5aa"/><circle cx="44" cy="51" r="33" fill="#1a1210"/><circle cx="44" cy="51" r="14" fill="#b7c23c"/><path d="M22 51a22 22 0 0 1 13-20M66 51a22 22 0 0 1-13 20" stroke="#6d675c" stroke-width="3"/><circle cx="44" cy="51" r="2" fill="#1a1210"/><path d="M82 27v29L66 71" stroke-width="11"/><path d="M82 27v29L66 71" stroke="#fffaf0" stroke-width="4"/><path d="M69 62l6 6-9 9-7-6z" fill="#c22a17" stroke-width="4"/><circle cx="82" cy="26" r="7" fill="#fffaf0"/><path d="M78 81h9" stroke="#c22a17" stroke-width="6"/></g></svg>`,
    colours: {
        page: "#aab53c",
        pale: "#dfe6a4",
        ink: "#15120f",
        hot: "#a3180f",
        count: "#d5e04c",
        danger: "#ff5236"
    },
    load: () => import("./index.ts")
};
