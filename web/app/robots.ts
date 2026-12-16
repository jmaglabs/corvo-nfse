import type { MetadataRoute } from "next";

/** A private instance has nothing to show a search engine. */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
