import { defineConfig } from "vitest/config";
import { plainList } from "./src/list.ts";

export default defineConfig({
    root: import.meta.dirname,
    cacheDir: "../../node_modules/.vite/apps/portal",
    server: { port: 4390, host: true },
    preview: { port: 4390, host: true },
    plugins: [
        {
            name: "plain-list",
            transformIndexHtml: html => html.replace("<!-- games -->", plainList())
        }
    ],
    build: {
        outDir: "./dist",
        emptyOutDir: true
    },
    test: {
        watch: false,
        environment: "node",
        include: ["src/**/*.test.ts"],
        reporters: ["default"]
    }
});
