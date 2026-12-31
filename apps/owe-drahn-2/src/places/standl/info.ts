import type { PlaceInfo } from "../place.ts";

export const standl: PlaceInfo = {
    id: "standl",
    name: "Würstelstand",
    line: "Three in the morning, one sausage left.",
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
