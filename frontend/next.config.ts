import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The floating dev badge overlaps the bottom nav; build/runtime error overlays still show.
  devIndicators: false,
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
