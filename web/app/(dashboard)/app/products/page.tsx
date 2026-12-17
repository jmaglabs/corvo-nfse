"use client";

import { LegacyRedirect } from "@/components/dashboard/legacy-redirect";

/** Old address: the products now live inside each company. */
export default function Legacy() {
  return <LegacyRedirect section="products" />;
}
