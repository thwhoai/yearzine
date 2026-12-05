import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone output so the app can run as `node server.js` on Cloud Run.
  output: "standalone",
  // Keep native/heavy server-only packages out of the bundler so they resolve
  // from node_modules at runtime (Chromium driver, EXIF worker threads).
  serverExternalPackages: ["playwright", "playwright-core", "exifr"],
};

export default nextConfig;
