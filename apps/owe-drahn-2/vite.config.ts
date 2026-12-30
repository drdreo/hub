import react from "@vitejs/plugin-react";
import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

const at = (p: string) => resolve(import.meta.dirname, p);
// Every labs/<name>/index.html is a standalone, throwaway experiment page. Built only with --mode labs.
const labs = existsSync(at("labs"))
    ? readdirSync(at("labs"))
          .filter(name => existsSync(at(`labs/${name}/index.html`)))
          .filter(name => !process.env.LABS || process.env.LABS.split(",").includes(name))
          .map(name => [`lab-${name}`, at(`labs/${name}/index.html`)])
    : [];

export default defineConfig(({ mode }) => ({
    root: import.meta.dirname,
    base: mode === "labs" ? "./" : "/",
    cacheDir: "../../node_modules/.vite/apps/owe-drahn-2",
    plugins: [react()],
    // Phones in the same wifi come by IP address or by the name of this machine. Nobody else gets in.
    server: { port: 4300, host: true, allowedHosts: [".local"], hmr: !process.env.NO_HMR },
    build: {
        outDir: mode === "labs" ? "./dist-gallery" : "./dist",
        emptyOutDir: true,
        target: "es2022",
        chunkSizeWarningLimit: 1200,
        rolldownOptions: {
            input: mode === "labs" ? Object.fromEntries(labs) : { main: at("index.html") }
        }
    },
    test: {
        watch: false,
        environment: "node",
        include: ["src/**/*.test.ts", "labs/drumherum/*.test.ts"],
        passWithNoTests: true
    }
}));
