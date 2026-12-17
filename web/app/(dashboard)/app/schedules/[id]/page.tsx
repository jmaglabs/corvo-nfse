"use client";

import { LegacyRedirect } from "@/components/dashboard/legacy-redirect";

/** Old address: a schedule now lives inside its company. */
export default function Legacy() {
  return <LegacyRedirect section="schedules" />;
}
