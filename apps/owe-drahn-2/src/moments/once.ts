/** True the first time on this device, and never again. Private mode forgets, so there it is true every time. */
export function once(what: string) {
    const key = `od2:once:${what}`;
    try {
        if (localStorage.getItem(key)) return false;
        localStorage.setItem(key, "1");
    } catch {
        /* private mode */
    }
    return true;
}
/** Has it happened yet? Does not use it up. */
export function happened(what: string) {
    try {
        return !!localStorage.getItem(`od2:once:${what}`);
    } catch {
        return false;
    }
}
