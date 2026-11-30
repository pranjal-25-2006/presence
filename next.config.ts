import type { NextConfig } from "next";

// Video work runs on a separate machine (Python, ffmpeg, Whisper can't run on Vercel). When
// VIDEO_WORKER_URL is set, the video routes are passed straight to it: same database, same login.
const worker = (process.env.VIDEO_WORKER_URL || "").replace(/\/$/, "");

const nextConfig: NextConfig = {
  // PGlite ships a WASM build of Postgres, Playwright drives a real browser and @sparticuz/chromium
  // is that browser on Vercel: keep them out of the bundle.
  serverExternalPackages: ["@electric-sql/pglite", "playwright-core", "@sparticuz/chromium"],
  // the serverless Chromium reads its compressed binary from its package folder at runtime
  outputFileTracingIncludes: { "/api/**/*": ["./node_modules/@sparticuz/chromium/bin/**", "./node_modules/playwright-core/**"] },
  outputFileTracingRoot: process.cwd(),
  // lets a production build run next to the dev server (NEXT_DIST_DIR=.next-build npm run build)
  distDir: process.env.NEXT_DIST_DIR || ".next",
  async rewrites() {
    if (!worker) return [];
    return {
      beforeFiles: [
        { source: "/api/projects/:path*", destination: `${worker}/api/projects/:path*` },
        { source: "/api/projects", destination: `${worker}/api/projects` },
        { source: "/api/files/:path*", destination: `${worker}/api/files/:path*` },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
