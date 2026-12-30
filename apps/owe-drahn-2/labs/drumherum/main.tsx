import { pickTake } from "../../src/labs/lab.ts";

void pickTake<() => Promise<{ start(): void }>>({
    a: () => import("./zuwabitten.tsx"),
    b: () => import("./daumen.tsx"),
    c: () => import("./zuaschaun.tsx")
})().then(t => t.start());
