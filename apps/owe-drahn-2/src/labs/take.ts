/** Which take of this lab to show: ?v=a (default), b, c... In the published gallery each take has its own page. */
export const takeId = (): string =>
    (window as any).__take ?? new URLSearchParams(window.location.search).get("v") ?? "a";

/** The take the URL asks for, or the first one. The id is anyone's input, so only names in the list count. */
export const pickTake = <T>(takes: Record<string, T>, id = takeId()): T => {
    const list = new Map(Object.entries(takes));
    return list.get(id) ?? [...list.values()][0]!;
};
