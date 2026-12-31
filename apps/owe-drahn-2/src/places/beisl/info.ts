import type { PlaceInfo } from "../place.ts";

/** A Krügerl, just poured, and already on the table. */
const sign = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g stroke="#1a1210" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"><path d="M66 42h12c9 0 13 6 13 14v10c0 9-5 15-14 15H66" fill="none" stroke-width="15"/><path d="M66 42h12c9 0 13 6 13 14v10c0 9-5 15-14 15H66" fill="none" stroke="#dfe6c4" stroke-width="6"/><path d="M19 34h50l-4 58H23z" fill="#e8971c"/><path d="M33 52v27M45 52v27M57 52v27" fill="none" stroke="#1a1210"/><path d="M27 38l3 48" fill="none" stroke="#ffd36b" stroke-width="4"/><path d="M14 36c-9-8-3-20 7-19 3-10 18-13 24-5 8-6 20-2 21 7 10-1 13 11 5 17-3 3-8 3-10 1-1 5-2 11-7 11s-5-7-7-10c-3 4-9 4-12 0-6 5-15 4-21-2z" fill="#fff6e0"/><path d="M28 24c2-3 6-3 8-1M50 22c3-2 6-1 7 1" fill="none" stroke-width="3.5"/></g></svg>`;

export const beisl: PlaceInfo = {
    id: "beisl",
    name: "Beisl",
    line: "The landlord has seen worse. Not much worse.",
    sign,
    colours: {
        page: "#94a878",
        pale: "#e3e6bd",
        ink: "#17190f",
        hot: "#8a2114",
        count: "#ffe3a3",
        danger: "#ff6f43"
    },
    load: () => import("./index.ts")
};
