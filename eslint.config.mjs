import { readdirSync } from "node:fs";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const hostRewroteConfig = readdirSync(import.meta.dirname).some((name) => name.endsWith(".next.config.ts"));

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: [
      "src/components/markdown/MarkdownView.tsx",
      "src/components/layout/Landing.tsx",
      "src/components/files/AttachmentThumbnail.tsx",
    ],
    rules: { "@next/next/no-img-element": "off" },
  },
  {
    files: ["src/lib/reload.ts"],
    rules: { "@next/next/no-location-assign-relative-destination": "off" },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".claude/**",
    ".audit/**",
    "coverage/**",
    "*.next.config.ts",
    ...(hostRewroteConfig ? ["next.config.ts"] : []),
  ]),
]);

export default eslintConfig;
