"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertTriangle, Plus, Settings } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { companies as companiesApi, invoices as invoicesApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { companyInvoicesHref, companyNfeHref, companySettingsHref } from "@/lib/company-scope";
import { listNfe, type NfeDocument } from "@/lib/nfe";
import { maskCnpj } from "@/lib/masks";
import type { Company, Invoice } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { InvoiceTable } from "@/components/dashboard/invoice-table";
import { NfeStatusBadge } from "@/components/nfe/nfe-status-badge";

const RECENT = 5;

/** The home of one company: who it is, what is missing, and its latest notes. Everything here belongs to this company only. */
export default function CompanyHomePage() {
  const { id: companyId } = useParams<{ id: string }>();
  const t = useTranslations("CompanyHome");
  const tc = useTranslations("Common");
  const tn = useTranslations("Nfe");
  const ts = useTranslations("Companies");
  const locale = useLocale();
  const { can } = useAuth();
  const [company, setCompany] = useState<Company | null>(null);
  const [notes, setNotes] = useState<Invoice[] | null>(null);
  const [products, setProducts] = useState<NfeDocument[] | null>(null);
  const [failed, setFailed] = useState(false);

  const issuesNfse = company?.issuesNfse ?? true;
  const issuesNfe = company?.issuesNfe ?? true;
  const seeNfse = can("nfse.invoices.view") && issuesNfse;
  const seeNfe = can("nfe.documents.view") && issuesNfe;

  useEffect(() => {
    const abort = new AbortController();
    companiesApi.get(companyId, abort.signal)
      .then((value) => { if (!abort.signal.aborted) { setCompany(value); setFailed(false); } })
      .catch(() => { if (!abort.signal.aborted) setFailed(true); });
    return () => abort.abort();
  }, [companyId]);

  useEffect(() => {
    if (!company || !seeNfse) return;
    const abort = new AbortController();
    invoicesApi.list({ companyId, limit: RECENT }, abort.signal)
      .then((page) => { if (!abort.signal.aborted) setNotes(page.items); })
      .catch(() => { if (!abort.signal.aborted) setNotes([]); });
    return () => abort.abort();
  }, [company, companyId, seeNfse]);

  useEffect(() => {
    if (!company || !seeNfe) return;
    const abort = new AbortController();
    listNfe({ companyId, limit: RECENT }, abort.signal)
      .then((page) => { if (!abort.signal.aborted) setProducts(page.items); })
      .catch(() => { if (!abort.signal.aborted) setProducts([]); });
    return () => abort.abort();
  }, [company, companyId, seeNfe]);

  if (failed) return <EmptyState tone="danger" icon={AlertTriangle} title={t("loadFailed")} />;
  if (!company) return <div className="skeleton h-[120px] rounded-[12px]" role="status" aria-label={tc("loading")} />;

  const name = company.tradeName || company.legalName;
  const money = new Intl.NumberFormat(locale === "pt" ? "pt-BR" : "en-US", { style: "currency", currency: "BRL" });
  const gaps = company.status === "pending_setup" ? (company.setupGaps ?? []) : [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={name}
        subtitle={`${maskCnpj(company.taxId)} · ${ts(`status.${company.status}`)}`}
        actions={
          <>
            {seeNfse && can("nfse.invoices.issue") && <Link href={companyInvoicesHref(companyId, "/new")} className="btn btn-accent"><Plus size={15} aria-hidden />{t("issueNfse")}</Link>}
            {seeNfe && can("nfe.documents.issue") && <Link href={companyNfeHref(companyId, "/new")} className="btn btn-secondary"><Plus size={15} aria-hidden />{t("issueNfe")}</Link>}
            {can("nfse.companies.view") && <Link href={companySettingsHref(companyId)} className="btn btn-ghost"><Settings size={15} aria-hidden />{t("settings")}</Link>}
          </>
        }
      />

      {company.status !== "ready" && (
        <div role="status" className={company.status === "blocked" ? "banner banner-danger" : "banner banner-warn"}>
          <span>
            {company.status === "blocked" ? t("blocked") : t("pendingSetup", { items: gaps.map((gap) => ts(`gaps.${gap}`)).join(", ") || t("pendingGeneric") })}{" "}
            <Link href={companySettingsHref(companyId)} className="underline">{t("finishSetup")}</Link>
          </span>
        </div>
      )}

      {seeNfse && (
        <Card className="overflow-hidden" data-testid="company-recent-nfse">
          <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-5">
            <h2 className="text-[15px] font-medium">{t("recentNfse")}</h2>
            <Link href={companyInvoicesHref(companyId)} className="text-[13px] text-text-3 hover:text-text">{t("seeAll")} →</Link>
          </div>
          <div className="border-t border-border">
            <InvoiceTable invoices={notes ?? []} loading={notes === null} emptyText={t("noNfse")} timeAgoT={tc} maxRows={RECENT} />
          </div>
        </Card>
      )}

      {seeNfe && (
        <Card className="overflow-hidden" data-testid="company-recent-nfe">
          <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-5">
            <h2 className="text-[15px] font-medium">{t("recentNfe")}</h2>
            <Link href={companyNfeHref(companyId)} className="text-[13px] text-text-3 hover:text-text">{t("seeAll")} →</Link>
          </div>
          <div className="border-t border-border">
            {products === null ? <div className="skeleton m-4 h-[72px] rounded-[10px]" aria-hidden /> : products.length === 0 ? <EmptyState title={t("noNfe")} /> : (
              <ul className="flex flex-col divide-y divide-border">
                {products.map((nfe) => (
                  <li key={nfe.id}>
                    <Link href={companyNfeHref(companyId, `/${nfe.id}`)} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-hover">
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-[14px] text-text">{nfe.recipient?.name || tn("table.consumerAnonymous")}</span>
                        <span className="font-mono text-[12px] text-text-4">{nfe.type === "nfce" ? "NFC-e" : "NF-e"}{nfe.number ? ` ${nfe.number}/${nfe.series}` : ""}</span>
                      </span>
                      <span className="flex items-center gap-3">
                        <span className="font-mono text-[13px] text-text-2">{money.format(Number(nfe.totals.vNF))}</span>
                        <NfeStatusBadge status={nfe.status} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      )}

      {!seeNfse && !seeNfe && <Badge variant="gray">{t("nothingToShow")}</Badge>}
    </div>
  );
}
