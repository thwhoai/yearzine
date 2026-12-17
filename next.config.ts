import type { NextConfig } from "next";

const publicDemo = process.env.YEARZINE_PUBLIC_DEMO === "1";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  // Standalone output so the app can run as `node server.js` on Cloud Run.
  output: publicDemo ? "export" : "standalone",
  ...(publicDemo && { pageExtensions: ["demo.tsx"] }),
  // Keep native/heavy server-only packages out of the bundler so they resolve
  // from node_modules at runtime (Chromium driver, EXIF worker threads, sharp).
  serverExternalPackages: [
    "playwright",
    "playwright-core",
    "exifr",
    "sharp",
    "heic-convert",
  ],
};

export default nextConfig;
