"use client";

import Link from "next/link";
import { Building2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { CompanyScope } from "@/lib/company-context";
import { maskCnpj } from "@/lib/masks";

/**
 * Which company the page is about, always in sight on small screens (on large ones the menu carries it).
 * The name and CNPJ come from the address, so they are always the company the notes below belong to.
 */
export function CompanyBar({ scope }: { scope: CompanyScope }) {
  const t = useTranslations("Sidebar.company");
  if (scope.status === "none") return null;
  return (
    <div data-testid="company-bar" className="mb-5 flex items-center justify-between gap-3 rounded-[10px] border border-border bg-surface px-3.5 py-2.5 lg:hidden">
      <div className="flex min-w-0 items-center gap-2.5">
        <Building2 size={16} aria-hidden className="flex-none text-accent" />
        <div className="min-w-0">
          <p className="truncate text-[14px] font-medium text-text">{scope.company ? scope.company.tradeName || scope.company.legalName : t("loading")}</p>
          {scope.company && <p className="font-mono text-[11.5px] text-text-3">{maskCnpj(scope.company.taxId)}</p>}
        </div>
      </div>
      <Link href="/app/companies" className="flex-none text-[13px] text-accent hover:underline">{t("switch")}</Link>
    </div>
  );
}

/** The address names a company this account does not have (in this environment). */
export function CompanyMissing() {
  const t = useTranslations("Sidebar.company");
  return (
    <div role="alert" className="flex flex-col items-start gap-4 rounded-[12px] border border-border bg-surface p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-[16px] font-semibold text-text">{t("missingTitle")}</h2>
        <p className="text-[14px] text-text-3">{t("missingHint")}</p>
      </div>
      <Link href="/app/companies" className="btn btn-secondary">{t("pick")}</Link>
    </div>
  );
}

/** A note opened under the wrong company in the address: nothing of it is shown, only the way to its own company. */
export function OtherCompanyNote({ href }: { href: string }) {
  const t = useTranslations("Sidebar.company");
  return (
    <div role="alert" className="flex flex-col items-start gap-4 rounded-[12px] border border-border bg-surface p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-[16px] font-semibold text-text">{t("otherCompanyTitle")}</h2>
        <p className="text-[14px] text-text-3">{t("otherCompanyHint")}</p>
      </div>
      <Link href={href} className="btn btn-secondary">{t("otherCompanyOpen")}</Link>
    </div>
  );
}
