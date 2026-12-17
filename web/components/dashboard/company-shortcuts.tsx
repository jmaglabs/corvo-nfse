"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { companies as companiesApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { companyHref, companyInvoicesHref, companyNfeHref } from "@/lib/company-scope";
import { maskCnpj } from "@/lib/masks";
import type { Company } from "@/lib/types";
import { Card } from "@/components/ui/card";

const SHOWN = 8;

/**
 * On the account overview: one card per company, each opening that company's own environment.
 * Notes are only ever issued and listed from inside a company, so from here the person picks which one.
 */
export function CompanyShortcuts() {
  const t = useTranslations("Overview.companies");
  const { can, tenantId, fiscalEnvironment } = useAuth();
  const allowed = can("nfse.companies.view");
  const [rows, setRows] = useState<Company[] | null>(null);

  useEffect(() => {
    if (!allowed || !tenantId) return;
    const abort = new AbortController();
    companiesApi.list({ limit: SHOWN + 1 }, abort.signal)
      .then((page) => { if (!abort.signal.aborted) setRows(page.items); })
      .catch(() => { if (!abort.signal.aborted) setRows([]); });
    return () => abort.abort();
  }, [allowed, tenantId, fiscalEnvironment]);

  if (!allowed || !rows || rows.length === 0) return null;
  const shown = rows.slice(0, SHOWN);
  return (
    <section aria-label={t("title")} data-testid="company-shortcuts" className="dash-in">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-[13px] font-medium text-text-3">{t("title")}</h2>
        <Link href="/app/companies" className="text-[13px] text-text-3 hover:text-text">{rows.length > SHOWN ? t("seeAll") : t("manage")} →</Link>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((company) => {
          const name = company.tradeName || company.legalName;
          return (
            <li key={company.id}>
              <Card className="flex h-full flex-col gap-3 p-4">
                <Link href={companyHref(company.id)} className="flex min-w-0 items-start gap-2.5 hover:text-accent" aria-label={t("enter", { name })}>
                  <Building2 size={16} aria-hidden className="mt-0.5 flex-none text-accent" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-[14.5px] font-medium">{name}</span>
                    <span className="font-mono text-[12px] text-text-3">{maskCnpj(company.taxId)}</span>
                  </span>
                </Link>
                <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                  {(company.issuesNfse ?? true) && can("nfse.invoices.view") && <Link href={companyInvoicesHref(company.id)} className="text-accent hover:underline">{t("nfse")}</Link>}
                  {(company.issuesNfe ?? true) && can("nfe.documents.view") && <Link href={companyNfeHref(company.id)} className="text-accent hover:underline">{t("nfe")}</Link>}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
