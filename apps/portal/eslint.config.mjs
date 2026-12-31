import baseConfig from "../../eslint.config.mjs";

export default [
    ...baseConfig,
    { ignores: ["dist", "out-tsc", "films", "tools"] },
    { files: ["**/*.ts"], rules: { "@typescript-eslint/no-non-null-assertion": "off" } }
];
