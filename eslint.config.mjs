import { readdirSync } from "node:fs";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// The host rewrites the config of a Next.js app before the build: it copies the
// config of the repository next to it and puts a wrapper in its place. The copy
// tells that the rewrite happened, so the wrapper in the place of the file of
// the repository is skipped by the lint there. At home the file of the
// repository is linted as every other file.
const hostRewroteConfig = readdirSync(import.meta.dirname).some((name) => name.endsWith(".next.config.ts"));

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
    // The copy of the config that the host writes next to the config itself.
    "*.next.config.ts",
    // The wrapper of the host, in the place of the config of the repository.
    ...(hostRewroteConfig ? ["next.config.ts"] : []),
  ]),
]);

export default eslintConfig;
