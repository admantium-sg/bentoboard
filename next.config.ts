import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.179.3"],
  output: "standalone",
  async redirects() {
    return [
      // The file list was the file explorer before, the file explorer was the workspace.
      { source: "/files", destination: "/file-list", permanent: true },
      { source: "/workspace", destination: "/file-explorer", permanent: true },
      { source: "/workspace/:path*", destination: "/file-explorer/:path*", permanent: true },
    ]
  },
};

export default nextConfig;
