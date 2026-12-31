/** What this tab remembers. Some browsers forbid the storage, then it remembers nothing and everything still works. */
export const memory = {
    get(key: string) {
        try {
            return sessionStorage.getItem(key);
        } catch {
            return null;
        }
    },
    set(key: string, value: string) {
        try {
            sessionStorage.setItem(key, value);
        } catch {
            // Only the way back out of a game starts without its picture.
        }
    },
    forget(key: string) {
        try {
            sessionStorage.removeItem(key);
        } catch {
            // Nothing was kept.
        }
    }
};
