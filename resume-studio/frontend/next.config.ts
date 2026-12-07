import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      { source: "/backend/:path*", destination: "http://127.0.0.1:8102/api/:path*" },
      { source: "/backend-health", destination: "http://127.0.0.1:8102/health" },
      // HR BRIDGE LINK (merge): the apply popup sends applications to the HR Bridge website's
      // mail server. Default address below; change it with HRBRIDGE_MAIL_API in frontend/.env.local.
      { source: "/hrbridge-api/:path*", destination: `${process.env.HRBRIDGE_MAIL_API ?? "http://127.0.0.1:5000"}/api/:path*` },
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

export default nextConfig;
