/** What is printed on the cards of the big moments. */
const COUNT = ["No", "One", "Two", "Three", "Four", "Five", "Six"];

export interface Obituary {
    sum: string;
    rule: string;
    /** Left out when it was the last one anyway. */ unused: string | null;
}
export const obituary = (e: { die: number; before: number }, lives: number): Obituary => ({
    sum: `${e.before} + ${e.die} = ${e.before + e.die}.`,
    rule: "Over 15 is dead.",
    unused: lives > 1 ? `${COUNT[lives] ?? lives} lives unused.` : null
});
/** The spot somebody is in when they get the die at fifteen. */
export const onlyAThree = (name: string | null, lives: number) => ({
    line: `Only a 3 saves ${name ?? "you"}`,
    // It is not quite true for the rich.
    small: name === null && lives > 1 ? "or a life: owe drahn" : null
});
