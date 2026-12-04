import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.PLU_EPHEMERAL_BUILD === "1" ? { experimental: {turbopackFileSystemCacheForDev:false,turbopackFileSystemCacheForBuild:false} } : {}),
  devIndicators: false,
  output: "standalone",
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
