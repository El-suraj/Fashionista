import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Browser tests build into their own folder (pointed at the test project) so they never clobber .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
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
