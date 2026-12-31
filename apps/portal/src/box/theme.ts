/** The table on which the boxes lie. `?table=teal` shows it in teal. */
interface Table {
    card: string;
    shadow: string;
    /** The name of the place is cut into the card: its lit edge, the dark below, the soft edge of that dark. */
    mark: [string, string, string];
    /** Light of the matches on the card. */
    glow: [number, number, number];
}
const TABLES: Record<"yellow" | "teal", Table> = {
    yellow: {
        card: "#ffc21a",
        shadow: "#6a3200",
        mark: ["#ffe08a", "#8f5200", "#c98200"],
        glow: [1, 0.6, 0.75]
    },
    teal: {
        card: "#1f8f86",
        shadow: "#032a2e",
        mark: ["#5cc0b2", "#0a4a4a", "#126a66"],
        glow: [1, 0.72, 0.3]
    }
};
export const tableName =
    new URLSearchParams(location.search).get("table") === "teal" ? "teal" : "yellow";
export const TABLE = TABLES[tableName];
