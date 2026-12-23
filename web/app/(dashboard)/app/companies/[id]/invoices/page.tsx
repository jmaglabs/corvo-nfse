"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { AlertTriangle, FileSpreadsheet, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { invoices as invoicesApi } from "@/lib/api";
import { useCursorPagination } from "@/lib/use-cursor-pagination";
import { useInvoiceCounts } from "@/lib/use-invoice-counts";
import { InvoiceTable } from "@/components/dashboard/invoice-table";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { INVOICE_ORIGINS, type InvoiceOriginKind } from "@/lib/invoice-origin";
import { SchedulePanel } from "@/components/schedules/schedule-panel";
import { ManualReviewActions } from "@/components/invoices/manual-review-actions";
import { PendingSalesPanel } from "@/components/dashboard/integrations/pending-sales-panel";
import { usePendingSales } from "@/lib/use-pending-sales";
import { InvoicePackageButton } from "@/components/invoices/invoice-package-button";
import { Select } from "@/components/ui/select";
import { companyInvoicesHref } from "@/lib/company-scope";

const FILTERS = ["all", "scheduled", "authorized", "processing", "manual_review", "rejected", "cancelled", "sales"] as const;
type Filter = (typeof FILTERS)[number];

export default function InvoicesPage() {
  return <Suspense><InvoicesList /></Suspense>;
}

function InvoicesList() {
  const t = useTranslations("Invoices");
  const tImports = useTranslations("Imports");
  const tIntegrations = useTranslations("Integrations");
  const { can } = useAuth();
  const tCommon = useTranslations("Common");
  const params = useSearchParams();
  // The company comes from the address: this page only ever lists, and issues for, this one.
  const { id: companyId } = useParams<{ id: string }>();
  const [filter, setFilter] = useState<Filter>(() => { const asked = params.get("filter"); return FILTERS.includes(asked as Filter) ? (asked as Filter) : "all"; });
  // Where the note came from is filtered by the API, so older pages are not missed either.
  const [origin, setOrigin] = useState<InvoiceOriginKind | "">("");
  const tOrigin = useTranslations("InvoiceOrigin");
  const reviewing = filter === "manual_review";
  // Every tab asks the API, so a note on an older page is never missed.
  const tab = filter === "sales" ? "all" : filter;
  const { items: invoices, loading, loadingMore, hasMore, error, loadMore, reload } = useCursorPagination(
    (cursor, signal) => invoicesApi.list({ limit: 50, cursor, companyId, ...(tab === "all" ? {} : tab === "scheduled" ? { scheduled: true } : { status: tab }), ...(origin ? { origin } : {}) }, signal),
    [companyId, tab, origin],
  );
  // Totals of the company in this environment and origin; null while loading or when they could not be read.
  const { counts, reload: reloadCounts } = useInvoiceCounts(companyId, origin);
  const failed = error !== null;
  // Sales of the integrations that did not become invoices: read from the integrations, shown as their own tab.
  const pendingSales = usePendingSales(true, companyId);
  const showingSales = filter === "sales";

  const rows = invoices ?? [];
  const countOf = (f: Exclude<Filter, "sales">) => (counts === null ? null : f === "all" ? counts.total : f === "scheduled" ? counts.scheduled : counts.byStatus[f]);
  const total = countOf(tab);
  const toDecide = countOf("manual_review") ?? 0;
  // Under Scheduled the schedules come first; the notes only show when there are any.
  const showingNotes = !showingSales && (filter !== "scheduled" || failed || rows.length > 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <>
            {can("nfse.invoices.view") && <InvoicePackageButton companyId={companyId} />}
            {can("nfse.invoices.issue") && (
            <>
              <Link href={companyInvoicesHref(companyId, "/import")} className="btn btn-secondary">
                <FileSpreadsheet size={15} aria-hidden />
                {tImports("openButton")}
              </Link>
              <Link href={companyInvoicesHref(companyId, "/new")} className="btn btn-accent">
                <Plus size={15} aria-hidden />
                {t("new")}
              </Link>
            </>
            )}
          </>
        }
      />

      <div
        role="group"
        aria-label={t("filterLabel")}
        className="dash-in dash-in-1 -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
      >
        {FILTERS.map((f) => {
          const active = filter === f;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(f)}
              className={cn(
                "inline-flex min-h-10 flex-none cursor-pointer items-center gap-2 rounded-full border px-4 text-[13px] transition-colors",
                active ? "border-border-strong bg-active text-text" : "border-transparent text-text-3 hover:text-text"
              )}
            >
              {t(`filters.${f}`)}
              {f === "sales" ? (
                !pendingSales.loading && <span className="font-mono text-[11px] text-text-4">{pendingSales.sales.length}</span>
              ) : (
                counts !== null && <span className="font-mono text-[11px] text-text-4">{countOf(f)}</span>
              )}
            </button>
          );
        })}
      </div>

      <label className="flex items-center gap-2 text-sm text-text-3">
        <span>{tOrigin("filterLabel")}</span>
        <Select value={origin} onChange={(e) => setOrigin(e.target.value as InvoiceOriginKind | "")} className="w-auto">
          <option value="">{tOrigin("all")}</option>
          {INVOICE_ORIGINS.map((o) => <option key={o} value={o}>{tOrigin(`kind.${o}`)}</option>)}
        </Select>
      </label>

      {!showingSales && pendingSales.sales.length > 0 && (
        <p role="status" className="banner banner-warn flex flex-wrap items-center justify-between gap-2">
          <span>{tIntegrations("pendingSales.banner", { count: pendingSales.sales.length })}</span>
          <button type="button" className="btn btn-secondary" onClick={() => setFilter("sales")}>{tIntegrations("pendingSales.bannerAction")}</button>
        </p>
      )}
      {showingSales && <PendingSalesPanel sales={pendingSales.sales} loading={pendingSales.loading} failed={pendingSales.failed} />}
      {!showingSales && !reviewing && toDecide > 0 && (
        <p role="status" className="banner banner-warn flex flex-wrap items-center justify-between gap-2">
          <span>{t("needsDecision", { count: toDecide })}</span>
          <button type="button" className="btn btn-secondary" onClick={() => setFilter("manual_review")}>{t("needsDecisionAction")}</button>
        </p>
      )}
      {filter === "scheduled" && <SchedulePanel companyId={companyId} />}
      {reviewing && !loading && can("nfse.invoices.issue") && <ManualReviewActions invoiceIds={rows.filter((i) => i.status === "manual_review").map((i) => i.id)} onDone={() => { reload(); reloadCounts(); }} />}
      {showingNotes && !loading && !failed && <p className="text-sm text-text-3">{total === null ? t("loadedRecords", { count: rows.length }) : t("loadedOfTotal", { count: rows.length, total })}</p>}
      {showingNotes && <Card className="dash-in dash-in-2 overflow-hidden" aria-live="polite">
        {failed ? (
          <EmptyState tone="danger" icon={AlertTriangle} title={t("loadFailed")} />
        ) : (
          <InvoiceTable invoices={rows} loading={loading} emptyText={t("noInvoices")} timeAgoT={tCommon} />
        )}
      </Card>}
      {!showingSales && hasMore && <Button loading={loadingMore} onClick={() => void loadMore()}>{t("loadMore")}</Button>}
    </div>
  );
}
