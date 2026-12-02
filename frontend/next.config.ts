import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The floating dev badge overlaps the bottom nav; build/runtime error overlays still show.
  devIndicators: false,
  // Deployed: the browser calls /api/* on this site and Vercel forwards it to the
  // API (API_PROXY_TARGET). Same-site requests keep the httpOnly session cookie
  // first-party, which browsers that block third-party cookies require.
  async rewrites() {
    const target = process.env.API_PROXY_TARGET?.replace(/\/$/, "");
    return target ? [{ source: "/api/:path*", destination: `${target}/:path*` }] : [];
  },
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
