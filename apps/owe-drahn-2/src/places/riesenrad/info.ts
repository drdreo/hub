import type { PlaceInfo } from "../place.ts";

export const riesenrad: PlaceInfo = {
    id: "riesenrad",
    name: "Riesenrad",
    line: "The higher the count, the higher the cabin.",
    sign: "",
    colours: {
        page: "#f0b323",
        pale: "#ffe6a6",
        ink: "#1a1210",
        hot: "#a01f12",
        count: "#f0b323",
        danger: "#ff5a36"
    },
    load: () => import("./index.ts")
};
