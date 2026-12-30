import { sentryVitePlugin } from "@sentry/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { ViteImageOptimizer } from "vite-plugin-image-optimizer";

export default defineConfig(({ mode }) => ({
    root: import.meta.dirname,
    cacheDir: "../../node_modules/.vite/apps/owe-drahn",
    mode,
    envDir: import.meta.dirname,
    server: {
        port: 4200,
        host: true
    },
    plugins: [
        react(),
        ViteImageOptimizer({
            png: { quality: 80 },
            jpeg: { quality: 75 },
            webp: { quality: 80 },
            avif: { quality: 70 }
        }),
        sentryVitePlugin({
            org: "drdreo",
            project: "owe-drahn",
            disable: process.env.NODE_ENV !== "production"
        })
    ],
    build: {
        outDir: "./dist",
        emptyOutDir: true,
        reportCompressedSize: true,
        sourcemap: true
    },
    test: {
        watch: false,
        globals: true,
        environment: "jsdom",
        passWithNoTests: true,
        include: ["src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
        reporters: ["default"],
        coverage: {
            reportsDirectory: "./test-output/vitest/coverage",
            provider: "v8"
        }
    }
}));
