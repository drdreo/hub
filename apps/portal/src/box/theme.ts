/** The table on which the boxes lie. `?table=teal` shows it in teal. */
interface Table {
    card: string;
    shadow: string;
    /** The second colour of the logo, a little off below its letters. */
    mark: string;
    /** Light of the matches on the card. */
    glow: [number, number, number];
}
const TABLES: Record<"yellow" | "teal", Table> = {
    yellow: {
        card: "#ffc21a",
        shadow: "#6a3200",
        mark: "#c98a00",
        glow: [1, 0.6, 0.75]
    },
    teal: {
        card: "#1f8f86",
        shadow: "#032a2e",
        mark: "#5cc0b2",
        glow: [1, 0.72, 0.3]
    }
};
export const tableName =
    new URLSearchParams(location.search).get("table") === "teal" ? "teal" : "yellow";
export const TABLE = TABLES[tableName];
