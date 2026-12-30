import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        projects: ["{apps,tools}/*/{vite,vitest}.config.ts", "packages/*/*/*/vitest.config.ts"]
    }
});
