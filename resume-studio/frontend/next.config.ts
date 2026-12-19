import { withReticle } from '@reticlehq/next';
import type { NextConfig } from "next";

const apiInternalUrl = (process.env.API_INTERNAL_URL ?? "http://127.0.0.1:8102").replace(/\/$/, "");

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      // Server-side only: in split deployments set API_INTERNAL_URL to the
      // FastAPI service origin. The browser always talks to this Next app.
      { source: "/backend/:path*", destination: `${apiInternalUrl}/api/:path*` },
      { source: "/backend-health", destination: `${apiInternalUrl}/health` },
    ];
  },
  async headers() {
    // No embeds, no sniffing, no referrer leakage to the AI/search backends
    // the app calls. No CSP meta games: the app ships no inline scripts and
    // no third-party code, so a strict baseline holds without breaking HMR.
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default withReticle(nextConfig);
