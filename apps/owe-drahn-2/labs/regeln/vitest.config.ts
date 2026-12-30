import { defineConfig } from "vitest/config";

// npx vitest run --config labs/regeln/vitest.config.ts
export default defineConfig({
    root: __dirname,
    test: { watch: false, environment: "node", include: ["**/*.test.ts"], testTimeout: 60_000 }
});
