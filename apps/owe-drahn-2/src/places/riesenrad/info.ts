import type { PlaceInfo } from "../place.ts";

export const riesenrad: PlaceInfo = {
    id: "riesenrad",
    name: "Riesenrad",
    line: "The higher the count, the higher the cabin. Getting off is not included.",
    sign: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><g stroke="#1a1210" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"><path d="M-6 30C22 4 78 4 106 30" fill="none" stroke-width="13"/><path d="M-6 30C22 4 78 4 106 30" fill="none" stroke="#e8b23a" stroke-width="5"/><path d="M50 12 20-6M50 12 80-6" fill="none"/><path d="M43 12h14v20H43z" fill="#e8b23a"/><path d="M12 44c4-14 72-14 76 0z" fill="#f6ead0"/><path d="M14 44h72v44H14z" fill="#c22d1c"/><path d="M20 50h17v17H20zM41.500 50h17v17h-17zM63 50h17v17H63z" fill="#a9d8d6"/><path d="M14 74h72" fill="none"/><path d="M10 88h80v6H10z" fill="#f6ead0"/></g><circle cx="50" cy="15" r="3.500" fill="#1a1210"/><path d="M45 67v-4c0-5 9-5 9 0v4z" fill="#1a1210"/><circle cx="49.500" cy="57.500" r="3.600" fill="#1a1210"/></svg>`,
    colours: {
        page: "#a5d2cd",
        pale: "#f5ecd4",
        ink: "#17242b",
        hot: "#b3231a",
        count: "#5a130d",
        danger: "#b0140c"
    },
    load: () => import("./index.ts")
};
