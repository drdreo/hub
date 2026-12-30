import nx from "@nx/eslint-plugin";
import baseConfig from "../../eslint.config.mjs";

export default [
    ...baseConfig,
    ...nx.configs["flat/react"],
    // labs are throwaway prototypes. What survives moves to src and gets linted there.
    { ignores: ["dist", "dist-gallery", "shots", "out-tsc", "scripts", "labs", "gallery"] },
    {
        files: ["**/*.ts", "**/*.tsx"],
        rules: {
            "@typescript-eslint/no-explicit-any": "off",
            "@typescript-eslint/no-non-null-assertion": "off",
            "@typescript-eslint/no-empty-function": "off"
        }
    }
];
