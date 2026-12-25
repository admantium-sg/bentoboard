import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".claude/**",
    ".audit/**",
    "coverage/**",
    // The config of the build of Hostinger: the server rewrites next.config.ts
    // before the build and leaves its wrapper and its copy next to it. Both are
    // generated there, and neither is a file of the repository.
    "next.config.ts",
    "*.next.config.ts",
  ]),
]);

export default eslintConfig;
