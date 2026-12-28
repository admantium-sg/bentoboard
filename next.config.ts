import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { NextConfig } from "next";

function readPackageVersion(): string {
  try {
    const raw = readFileSync(join(process.cwd(), "package.json"), "utf8");
    const parsed = JSON.parse(raw) as { version?: unknown };
    if (typeof parsed.version === "string" && parsed.version.trim() !== "") {
      return parsed.version.trim();
    }
  } catch {
  }
  return "0.0.0";
}

function readCommitHash(): string {
  try {
    const hash = execSync("git rev-parse --short HEAD", {
      cwd: process.cwd(),
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim();
    if (hash !== "") return hash;
  } catch {
  }
  return "dev";
}

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.179.3"],
  output: "standalone",
  env: {
    NEXT_PUBLIC_APP_VERSION: readPackageVersion(),
    NEXT_PUBLIC_COMMIT_HASH: readCommitHash(),
  },
  async redirects() {
    return [
      { source: "/files", destination: "/file-list", permanent: true },
      { source: "/workspace", destination: "/file-explorer", permanent: true },
      { source: "/workspace/:path*", destination: "/file-explorer/:path*", permanent: true },
    ]
  },
};

export default nextConfig;
