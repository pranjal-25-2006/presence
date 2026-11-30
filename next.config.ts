import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite ships a WASM build of Postgres and Playwright drives a real browser: keep both out of the bundle.
  serverExternalPackages: ["@electric-sql/pglite", "playwright-core"],
  outputFileTracingRoot: process.cwd(),
  // lets a production build run next to the dev server (NEXT_DIST_DIR=.next-build npm run build)
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
