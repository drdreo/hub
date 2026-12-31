/** When things hit, in ms of show time. The house, the cup, the mats and the printed cards all keep to it. */
export const BEATS = {
    /** After the die that kills is out: the cup comes down on it, and the notice with it. */
    lid: 430,
    /** After `owed`: the life die is back on the table, one lower. The count falls with it, never before. */
    slam: 640,
    /** After `chose`: the cup bumps into the edge of the table in front of whoever has to go. */
    bump: 480,
    /** How long nothing at all happens once the count stands on 15. */
    fifteen: 600
};
/** Until the count has climbed from `before` to `total`. */
export const climb = (before: number, total: number) => {
    const k = Math.min(1, Math.max(0, (total - 9) / 6));
    return 240 + (total - before) * 34 + k * k * (3 - 2 * k) * 260;
};
/** When it stands on `total` for the first time. After that it only leans a little too far and settles. */
export const arrive = (before: number, total: number) => climb(before, total) * 0.72;
