"use client";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { companies } from "@/lib/api";
import type { ExternalImport } from "@/lib/external-import";
import { useApiErrorText } from "@/lib/use-api-error";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";

/** Today in Brasília as YYYY-MM-DD: the latest day the import can start from. */
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

/** Imports the notes a company issued outside Corvo (another system, or the national portal itself). Per company; hidden in the test environment. */
export function ExternalImportCard({ companyId, canManage }: { companyId: string; canManage: boolean }) {
  const t = useTranslations("ExternalImport");
  const locale = useLocale();
  const apiError = useApiErrorText();
  const [data, setData] = useState<ExternalImport | null>(null);
  const [from, setFrom] = useState("");
  const [busy, setBusy] = useState<"save" | "off" | "sync" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    companies.externalImport(companyId, abort.signal).then(setData).catch(() => undefined);
    return () => abort.abort();
  }, [companyId]);

  if (!data || !data.available) return null;
  const intl = locale === "pt" ? "pt-BR" : "en-US";
  const day = (value: string) => new Intl.DateTimeFormat(intl, { timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
  const when = (value: string) => new Intl.DateTimeFormat(intl, { dateStyle: "short", timeStyle: "short" }).format(new Date(value));

  async function run(kind: "save" | "off" | "sync", action: () => Promise<ExternalImport>, done: string, failed: string) {
    setError(null);
    setNotice(null);
    setBusy(kind);
    try {
      setData(await action());
      setNotice(done);
    } catch (cause) {
      setError(apiError(cause, failed));
    } finally {
      setBusy(null);
    }
  }

  function activate() {
    if (!from) return setError(t("fromRequired"));
    if (from > today()) return setError(t("fromFuture"));
    void run("save", () => companies.setExternalImport(companyId, { enabled: true, from }), t("saved"), t("failed"));
  }

  const stats = [
    ["lastRun", data.lastRunAt ? when(data.lastRunAt) : t("never")],
    ["imported", String(data.imported)],
    ...(data.pending > 0 ? [["pending", String(data.pending)]] : []),
  ] as const;
  return (
    <Card className="flex flex-col gap-4 p-5" data-testid="external-import-card">
      <div>
        <h2 className="text-base font-medium">{t("title")}</h2>
        <p className="mt-1 text-sm text-text-3">{t("hint")}</p>
      </div>
      {!data.certificateReady && <p role="note" className="banner banner-warn">{t("needsCertificate")}</p>}
      {data.enabled && data.from ? (
        <>
          <p className="text-sm">{t("active", { date: day(data.from) })}</p>
          <dl className="flex flex-col gap-1.5 border-t border-border pt-4 text-sm">
            {stats.map(([key, value]) => (
              <div key={key} className="flex items-baseline justify-between gap-3">
                <dt className="text-text-3">{t(key)}</dt>
                <dd className="font-mono tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {data.lastError && <p role="alert" className="banner banner-warn">{t("lastError")}</p>}
          <p className="text-[12.5px] text-text-3">{t("schedule")}</p>
          {canManage && (
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" loading={busy === "sync"} disabled={busy !== null} onClick={() => void run("sync", () => companies.syncExternalImport(companyId), t("syncRequested"), t("syncFailed"))}>{t("syncNow")}</Button>
              <Button variant="ghost" loading={busy === "off"} disabled={busy !== null} onClick={() => void run("off", () => companies.setExternalImport(companyId, { enabled: false }), t("turnedOff"), t("failed"))}>{t("deactivate")}</Button>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="text-[12.5px] text-text-3">{t("rules")}</p>
          {canManage && (
            <form className="flex flex-col gap-3 border-t border-border pt-4" onSubmit={(event) => { event.preventDefault(); activate(); }}>
              <Field label={t("fromLabel")} hint={t("fromHint")} className="w-full max-w-xs">
                {(control) => <Input {...control} type="date" max={today()} value={from} onChange={(event) => { setFrom(event.target.value); setError(null); }} />}
              </Field>
              <div><Button type="submit" loading={busy === "save"} disabled={busy !== null}>{t("activate")}</Button></div>
            </form>
          )}
        </>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {notice && <p role="status" className="text-sm text-text-3">{notice}</p>}
    </Card>
  );
}
