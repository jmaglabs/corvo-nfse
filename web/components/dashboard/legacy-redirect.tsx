"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { companies, invoices, schedules } from "@/lib/api";
import { getNfe } from "@/lib/nfe";
import { companyHref, legacyTarget, type LegacySection } from "@/lib/company-scope";
import { DetailSkeleton } from "@/components/ui/detail-skeleton";

/** The pages of a section that have no id: `/app/invoices/new` is `new`, `/app/invoices/ID` is a note. */
const NAMED: Record<LegacySection, readonly string[]> = { invoices: ["new", "import"], nfe: ["new", "number-gaps"], products: [], schedules: [], customers: [] };

/**
 * Old addresses (`/app/invoices`, `/app/nfe/ID`, `/app/invoices/new`…) from bookmarks, e-mails, webhooks and integrations.
 * Notes now live inside their company, so this sends the person there: a note opens in the company that issued it, and a page
 * without a note opens in the only company, or asks which company when there are several (never a guess).
 */
export function LegacyRedirect({ section }: { section: LegacySection }) {
  const t = useTranslations("Sidebar.company");
  const router = useRouter();
  const pathname = usePathname();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    const rest = pathname.replace(new RegExp(`^/app/${section}`), "").replace(/\/+$/, "");
    const search = window.location.search;
    const target = rest.slice(1);
    const go = (path: string) => { if (!abort.signal.aborted) router.replace(path); };
    const fail = () => { if (!abort.signal.aborted) setFailed(true); };

    if (target && !NAMED[section].includes(target) && !target.includes("/")) {
      // A note: it knows its company.
      const read = section === "nfe" ? getNfe(target, abort.signal) : section === "schedules" ? schedules.get(target) : invoices.get(target, abort.signal);
      read.then((note) => go(legacyTarget(note.companyId, section, rest, search))).catch(fail);
      return () => abort.abort();
    }
    companies.list({ limit: 2 }, abort.signal)
      .then((page) => {
        if (page.items.length === 1) go(legacyTarget(page.items[0].id, section, rest, search));
        else if (page.items.length === 0) go("/app/companies");
        else go(`/app/companies?pick=${encodeURIComponent(`${section}${rest}`)}`);
      })
      .catch(fail);
    return () => abort.abort();
  }, [pathname, section, router]);

  if (failed) return (
    <div role="alert" className="flex flex-col items-start gap-4">
      <p>{t("redirectFailed")}</p>
      <Link href="/app/companies" className="btn btn-secondary">{t("pick")}</Link>
    </div>
  );
  return <DetailSkeleton label={t("opening")} />;
}

/** `?pick=invoices/new` from the old address: the page the person wanted, to open in the company they choose. Anything else is ignored. */
export function pickedPage(value: string | null): string | null {
  return value && /^(invoices(\/(new|import))?|nfe(\/(new|number-gaps))?|products|customers)$/.test(value) ? value : null;
}

/** Where the company chosen from the list goes: the picked page of that company, or its home. */
export function companyEntryHref(companyId: string, pick: string | null): string {
  return pick ? companyHref(companyId, `/${pick}`) : companyHref(companyId);
}
