import { takeId } from "../../src/labs/lab.ts";

const takes: Record<string, () => Promise<{ start(): void }>> = {
    a: () => import("./zuwabitten.tsx"),
    b: () => import("./daumen.tsx"),
    c: () => import("./zuaschaun.tsx")
};
void (takes[takeId()] ?? takes["a"]!)().then(t => t.start());
