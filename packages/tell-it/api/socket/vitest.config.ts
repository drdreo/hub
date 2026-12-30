import { defineConfig } from "vitest/config";

export default defineConfig({
    root: import.meta.dirname,
    cacheDir: "../../../../node_modules/.vite/packages/tell-it/api/socket",
    test: {
        name: "@tell-it-api/socket",
        watch: false,
        globals: true,
        environment: "node",
        passWithNoTests: true,
        include: ["src/**/*.{test,spec}.ts"],
        reporters: ["default"],
        coverage: { reportsDirectory: "./test-output/vitest/coverage", provider: "v8" }
    }
});
