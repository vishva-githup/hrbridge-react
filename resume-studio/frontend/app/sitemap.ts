import type { MetadataRoute } from "next";

/** Only public pages belong here. Everything else requires sign-in,
 * so crawlers are never invited to gated app routes. */
const PUBLIC_PATHS = ["/", "/login", "/signup", "/privacy", "/terms"] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3001").replace(/\/$/, "");
  return PUBLIC_PATHS.map((path) => ({
    url: `${base}${path}`,
    lastModified: new Date(),
    changeFrequency: path === "/" ? "weekly" : "yearly",
    priority: path === "/" ? 1 : 0.4,
  }));
}
