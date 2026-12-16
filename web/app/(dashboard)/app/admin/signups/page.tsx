"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, DataTableSkeleton, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { formatDate } from "@/lib/i18n-helpers";
import { platformAdmin, type PlatformSignup } from "@/lib/platform-admin";
import { useApiErrorText } from "@/lib/use-api-error";

/** Platform admin: account requests waiting for approval, and the refused ones. */
export default function AdminSignupsPage() {
  const t = useTranslations("Admin.signups");
  const tc = useTranslations("Admin.common");
  const tg = useTranslations("Common");
  const locale = useLocale();
  const apiError = useApiErrorText();

  const [rows, setRows] = useState<PlatformSignup[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    platformAdmin.signups(controller.signal).then(
      (items) => { setRows(items); setLoading(false); },
      (cause: unknown) => { if (!controller.signal.aborted) { setError(apiError(cause, tc("loadFailed"))); setLoading(false); } },
    );
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const decide = useCallback(async (row: PlatformSignup, decision: "approve" | "reject") => {
    setBusyId(row.id); setError(""); setNotice("");
    try {
      await platformAdmin.decideSignup(row.id, decision);
      setRows((current) => decision === "approve"
        ? current.filter((item) => item.id !== row.id)
        : current.map((item) => (item.id === row.id ? { ...item, status: "rejected" as const } : item)));
      setNotice(t(decision === "approve" ? "approved" : "rejected", { email: row.email }));
    } catch (cause) { setError(apiError(cause, t("failed"))); }
    finally { setBusyId(null); }
  }, [apiError, t]);

  const columns: Column<PlatformSignup>[] = [
    { id: "email", header: t("columns.email"), primary: true, cell: (s) => <span className="font-medium text-text">{s.email}</span> },
    { id: "name", header: t("columns.name"), hideOnMobile: true, cell: (s) => <span className="text-text-2">{s.name || "—"}</span> },
    { id: "requestedAt", header: t("columns.requestedAt"), cell: (s) => <span className="text-[13px] text-text-3">{formatDate(s.createdAt, locale)}</span> },
    { id: "status", header: t("columns.status"), cell: (s) => <span className="text-[13px] text-text-2">{t(`status.${s.status}`)}</span> },
    {
      id: "actions", header: t("columns.actions"), action: true,
      cell: (s) => (
        <div className="flex justify-end gap-2">
          <Button size="sm" onClick={() => void decide(s, "approve")} disabled={busyId !== null}>{t("approve")}</Button>
          {s.status === "pending" && (
            <Button size="sm" variant="ghost" onClick={() => void decide(s, "reject")} disabled={busyId !== null}>{t("reject")}</Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      {notice && <p role="status" className="text-[13px] text-ok">{notice}</p>}
      {error && <p role="alert" className="banner banner-danger">{error}</p>}
      {loading ? <DataTableSkeleton label={tg("loading")} /> : rows.length === 0 ? (
        !error && <EmptyState icon={UserCheck} title={t("empty")} />
      ) : (
        <DataTable columns={columns} rows={rows} rowKey={(s) => s.id} caption={t("title")} />
      )}
    </div>
  );
}
