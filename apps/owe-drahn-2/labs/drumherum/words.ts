/** Two everyday words make a room: easy to shout across a pub, impossible to mishear twice. */
const FIRST =
    "Knödl Semmel Gulasch Leberkas Schnitzl Strudl Mostbirn Kren Palatschinkn Zwetschkn Krapfn Speck Erdäpfl Paradeiser Kipferl Germknödl Schwammerl Radi Marilln Topfn Beisl Gössn Sautanz Alm Dachbodn Kella Fasching Sonntags Nudl Wurschtl";
const SECOND =
    "Watschn Krampus Gspusi Schlawiner Dackel Lauser Haxn Tandler Strizzi Remmidemmi Gfrast Zwerg Fetzn Kasperl Raunzer Schmäh Pantscherl Hallodri Gams Dodl Jodler Krawall Wappler Hatscher Zniachtl Tschick Gaudi Grantler Spitzbua Gschichtl";
export const HEADS = FIRST.split(" "),
    TAILS = SECOND.split(" ");

/** The way it is spelled in a link: lower case, no umlauts. */
export const slug = (s: string) =>
    s
        .trim()
        .toLowerCase()
        .replace(/ä/g, "ae")
        .replace(/ö/g, "oe")
        .replace(/ü/g, "ue")
        .replace(/ß/g, "ss")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
/** People type o for ö. Forgive that, and doubled letters. */
const loose = (s: string) =>
    slug(s)
        .replace(/([aou])e/g, "$1")
        .replace(/(.)\1/g, "$1");

export const newWord = (r = Math.random) =>
    `${HEADS[Math.floor(r() * HEADS.length)]}-${TAILS[Math.floor(r() * TAILS.length)]}`;

const split = (raw: string) => raw.trimStart().split(/[\s-]+/);
/** The proper spelling, or null when those are not our words. */
export function readWord(raw: string): string | null {
    const [a = "", b = ""] = split(raw.trim());
    const find = (xs: string[], s: string) => xs.find(x => loose(x) === loose(s));
    const h = find(HEADS, a),
        t = find(TAILS, b);
    return h && t ? `${h}-${t}` : null;
}
/** Up to three completions for what has been typed so far. */
export function complete(raw: string): string[] {
    const [a = "", b] = split(raw);
    if (!loose(a)) return [];
    if (b === undefined)
        return HEADS.filter(x => loose(x).startsWith(loose(a)))
            .slice(0, 3)
            .map(x => `${x}-`);
    const head = HEADS.find(x => loose(x) === loose(a));
    if (!head || !loose(b)) return [];
    return TAILS.filter(x => loose(x).startsWith(loose(b)))
        .slice(0, 3)
        .map(x => `${head}-${x}`);
}

/** How many letters to change, add or drop. */
function distance(a: string, b: string) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++)
            next[j] = Math.min(
                row[j]! + 1,
                next[j - 1]! + 1,
                row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)
            );
        row = next;
    }
    return row[b.length]!;
}
/** The table they probably meant, when a link or a word was written wrong. */
export function nearest(raw: string): string | null {
    const [a = "", b = ""] = split(raw.trim());
    const find = (xs: string[], s: string) => {
        const best = xs
            .map(x => ({ x, d: distance(loose(x), loose(s)) }))
            .sort((p, q) => p.d - q.d)[0]!;
        return s && best.d <= Math.max(1, Math.floor(loose(s).length / 3)) ? best.x : null;
    };
    const h = find(HEADS, a),
        t = find(TAILS, b);
    return h && t ? `${h}-${t}` : null;
}
