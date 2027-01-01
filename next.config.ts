import { existsSync } from "node:fs";
import type { NextConfig } from "next";

import { shortStudyPaths } from "./src/features/navigation/hue-path";

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  env: { NEXT_PUBLIC_HUE_SUPPLEMENT: existsSync("public/hue/pois-wemap.geojson") ? "1" : "0" },
  output: "standalone",
  // The release workflow runs tsc in a separate required job.
  typescript: { ignoreBuildErrors: process.env.ECOM_PARALLEL_TSC === "1" },
  // Keep the dev compiler cache isolated from production servers. Sharing
  // `.next` lets a running `next start` serve an old HTML manifest with a
  // newer dev asset graph, which produces 400s for every client bundle.
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
  async rewrites() {
    return [...shortStudyPaths, "/guide"].map((source) => ({ source, destination: `/hue${source}` }));
  },
  async headers() {
    return [
      {
        source: "/hue/:layer(city|wards|roads|pois|companies).geojson",
        has: [{ type: "query", key: "v", value: "[a-f0-9]{16}" }],
        missing: [{ type: "query", key: "retry" }],
        headers: [{ key: "Cache-Control", value: "private, max-age=31536000, immutable" }],
      },
      {
        source: "/:path*",
        headers: [
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
        ],
      },
      {
        // Keep geolocation denied globally except on both fieldwork paths where
        // user-initiated field GPS capture is explicitly enabled.
        source: "/((?!(?:hue/)?fieldwork(?:/|$)).*)",
        headers: [
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
          },
        ],
      },
      {
        source: "/:prefix(hue)?/fieldwork",
        headers: [
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(self), payment=(), usb=()",
          },
        ],
      },
      {
        source: "/((?!embed(?:/|$)).*)",
        headers: [{ key: "X-Frame-Options", value: "DENY" }],
      },
      {
        // API routes emit X-Content-Type-Options in observeApi(); excluding them
        // prevents Next.js from appending a duplicate header value on Route Handlers.
        source: "/((?!api(?:/|$)).*)",
        headers: [{ key: "X-Content-Type-Options", value: "nosniff" }],
      },
      {
        // Study AI NDJSON must reach the browser chunk by chunk; Nginx must not
        // buffer it and Cloudflare must bypass cache to avoid edge buffering.
        source: "/api/hue/study-ai",
        headers: [
          { key: "X-Accel-Buffering", value: "no" },
          { key: "CDN-Cache-Control", value: "no-store" },
          { key: "Cloudflare-CDN-Cache-Control", value: "no-store" },
        ],
      },
      {
        source: "/:area(internal|admin)/:path*",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
} satisfies NextConfig;

export default nextConfig;
