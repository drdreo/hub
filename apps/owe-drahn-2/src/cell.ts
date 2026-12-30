import { useSyncExternalStore } from "react";

/** A value that React and the 3D stage can both watch. */
export class Cell<T> {
    private subs = new Set<() => void>();
    constructor(private v: T) {}
    get value() {
        return this.v;
    }
    set value(v: T) {
        this.v = v;
        for (const s of this.subs) s();
    }
    subscribe = (fn: () => void) => {
        this.subs.add(fn);
        return () => void this.subs.delete(fn);
    };
}
export const useCell = <T>(c: Cell<T>) => useSyncExternalStore(c.subscribe, () => c.value);
