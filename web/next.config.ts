import { withPostHogConfig } from "@posthog/nextjs-config";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

/** Private screens must never be indexed, even when linked from elsewhere. */
const noIndex = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];

const staticAssetCache = [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" }];

const nextConfig: NextConfig = {
  output: "standalone",
  // AVIF first, WebP as fallback; the PNG source is only served to browsers without either.
  // Optimized copies are kept for 30 days (the default is 4 hours); the source images rarely change.
  images: { formats: ["image/avif", "image/webp"], minimumCacheTTL: 60 * 60 * 24 * 30 },
  // Two root layouts ([locale] and (dashboard)) need a global 404 page.
  experimental: { globalNotFound: true },
  // The proxy collapses trailing slashes onto the final URL (for example /docs/ → /pt/docs).
  // Next's own 308 to the slash-less path would run first and add a hop.
  skipTrailingSlashRedirect: true,
  async headers() {
    return [
      // Images and logos in /public: the browser keeps them for 30 days instead of 4 hours.
      { source: "/:dir(integrations)/:file*", headers: staticAssetCache },
      { source: "/app/:path*", headers: noIndex },
      { source: "/login", headers: noIndex },
      { source: "/mcp/:path*", headers: noIndex },
      { source: "/:locale(en|pt)/docs/:path*", headers: noIndex },
    ];
  },
};

const uploadSourcemaps = Boolean(process.env.POSTHOG_API_KEY && process.env.POSTHOG_PROJECT_ID);

// Source maps go to the PostHog app host, not the ingestion host used by the browser SDK.
export default uploadSourcemaps
  ? withPostHogConfig(withNextIntl(nextConfig), {
      personalApiKey: process.env.POSTHOG_API_KEY!,
      projectId: process.env.POSTHOG_PROJECT_ID,
      host: process.env.NEXT_PUBLIC_POSTHOG_HOST?.replace(".i.posthog.com", ".posthog.com"),
      sourcemaps: { enabled: true, deleteAfterUpload: true },
    })
  : withNextIntl(nextConfig);
