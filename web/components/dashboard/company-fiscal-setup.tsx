"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { companies } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { effectiveFiscalProfiles, fiscalToday, resolveServiceState } from "@/lib/company-fiscal";
import type { Company, CompanyFiscalProfile, CompanyServiceTaxProfile } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Field } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { CompanyFiscalProfileForm } from "./company-fiscal-profile-form";
import { CompanyServiceProfileForm } from "./company-service-profile-form";
import { useApiErrorText } from "@/lib/use-api-error";

type Fact = [label: string, value: string | boolean | null, kind?: "date" | "dateTime" | "code"];
type Review = { kind: "profile"; value: CompanyFiscalProfile } | { kind: "service"; value: CompanyServiceTaxProfile };
type Editor = { kind: "profile"; value: CompanyFiscalProfile | null } | { kind: "service"; value: CompanyServiceTaxProfile | null };
type Loaded = { key: string; profiles: CompanyFiscalProfile[]; services: CompanyServiceTaxProfile[]; error: string | null };

/** Dated, saved configuration; issuance still runs the authoritative fiscal pipeline. */
export function CompanyFiscalSetup({ company }: { company: Company }) {
  const { fiscalEnvironment, can } = useAuth();
  // Reset review and edit state when the active company/environment changes.
  return <FiscalSetup key={`${company.tenantId}:${company.id}:${fiscalEnvironment}`} company={company} canView={can("nfse.companies.view")} canManage={can("nfse.companies.manage")} />;
}
function FiscalSetup({ company, canView, canManage }: { company: Company; canView: boolean; canManage: boolean }) {
  const t = useTranslations("CompanyFiscal"); const locale = useLocale();
  const apiError = useApiErrorText();
  const [date, setDate] = useState(fiscalToday);
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [approving, setApproving] = useState(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const busy = useRef(false);
  const requestKey = `${date}:${revision}`;
  useEffect(() => {
    if (!canView || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const abort = new AbortController();
    Promise.all([companies.fiscalProfiles(company.id, abort.signal), companies.serviceTaxProfiles(company.id, date, abort.signal)])
      .then(([profiles, services]) => { if (!abort.signal.aborted) setLoaded({ key: requestKey, profiles, services, error: null }); })
      .catch((cause: unknown) => { if (!abort.signal.aborted) setLoaded({ key: requestKey, profiles: [], services: [], error: apiError(cause, t("failed")) }); });
    return () => abort.abort();
  }, [company.id, date, requestKey, canView, t]);
  const data = loaded?.key === requestKey ? loaded : null;
  const activeProfiles = effectiveFiscalProfiles(data?.profiles ?? [], date);
  const active = activeProfiles.length === 1 ? activeProfiles[0] : null;
  const startReview = (value: Review) => { setEditor(null); setReview(value); setAcknowledged(false); setApprovalError(null); };
  const refresh = (effectiveFrom?: string, effectiveUntil?: string | null) => {
    if (effectiveFrom && (date < effectiveFrom || (effectiveUntil && date >= effectiveUntil))) setDate(effectiveFrom);
    setEditor(null); setReview(null); setAcknowledged(false); setRevision(value => value + 1);
  };
  async function approve() {
    if (!review || !acknowledged || !canManage || busy.current) return;
    busy.current = true; setApproving(true); setApprovalError(null);
    try {
      if (review.kind === "profile") await companies.approveFiscalProfile(company.id, review.value.id);
      else await companies.approveServiceTaxProfile(company.id, review.value.id);
      refresh();
    } catch (cause) { setApprovalError(apiError(cause, t("approvalFailure"))); }
    finally { busy.current = false; setApproving(false); }
  }
  const day = (value: string) => { const [year, month, dayOfMonth] = value.slice(0, 10).split("-"); return locale === "pt" ? `${dayOfMonth}/${month}/${year}` : `${month}/${dayOfMonth}/${year}`; };
  const dateTime = (value: string) => { const parsed = new Date(value); return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString(locale === "pt" ? "pt-BR" : "en-US", { dateStyle: "short", timeStyle: "short" }); };
  const display = ([, value, kind]: Fact) => {
    if (value === null || value === "") return <span className="text-text-4">{t("missing")}</span>;
    if (typeof value === "boolean") return t(value ? "yes" : "no");
    if (kind === "date") return day(value);
    if (kind === "dateTime") return dateTime(value);
    if (kind === "code") return <span className="font-mono text-[13px]">{value}</span>;
    return value;
  };
  const facts = (groups: [string, Fact[]][]) => <div className="flex flex-col gap-3">{groups.map(([group, items]) => <div key={group} className="rounded-[10px] border border-border-soft bg-bg p-4">
    <p className="eyebrow">{t(`groups.${group}`)}</p>
    <dl className="mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-2">{items.map(item => <div key={item[0]} className="min-w-0"><dt className="text-[12px] text-text-3">{t(item[0])}</dt><dd className="mt-0.5 break-words text-[14px]">{display(item)}</dd></div>)}</dl>
  </div>)}</div>;
  const profileFacts = (profile: CompanyFiscalProfile) => facts([
    ["profileRegime", [["regime", t(`regimes.${profile.taxRegime}`)], ["simpleNational", profile.simpleNational], ["specialRegime", profile.specialTaxRegime]]],
    ["period", [["validFrom", profile.validFrom, "date"], ["validUntil", profile.validUntil ? profile.validUntil : t("noEnd"), profile.validUntil ? "date" : undefined]]],
    ["ibs", [["ibsOption", profile.ibsCbsRegularOption], ["ibsFrom", profile.ibsCbsRegularFrom, "date"]]],
    ["approval", [["source", profile.source, "code"], ["approvedAt", profile.reviewedAt, "dateTime"]]],
  ]);
  const serviceFacts = (service: CompanyServiceTaxProfile) => facts([
    ["identification", [["name", service.name], ["serviceCode", service.serviceCode, "code"], ["municipalServiceCode", service.municipalServiceCode, "code"], ["nbsCode", service.nbsCode, "code"]]],
    ["operation", [["operationNature", t(`operations.${service.operationNature}`)], ["operationIndicator", service.operationIndicator, "code"], ["incidenceMunicipalityCode", service.incidenceMunicipalityCode, "code"], ["regimeApplicability", service.regimeApplicability.map(regime => t(`regimes.${regime}`)).join(" · ") || t("allRegimes")]]],
    ["taxation", [["issTaxation", service.issTaxation ? t(`iss.${service.issTaxation}`) : null], ["issRate", service.issRate], ["issWithholdingDefault", service.issWithholdingDefault], ["cst", service.cst, "code"], ["classCode", service.classCode, "code"]]],
    ["withholdings", [["withholdingPolicy", t(`withholding.${service.withholdingPolicy}`)], ["withholdingRates", Object.entries(service.withholdingRates).map(([key, value]) => `${key.toUpperCase()}: ${value}%`).join(" · ")]]],
    ["servicePeriod", [["effectiveFrom", service.effectiveFrom, "date"], ["effectiveUntil", service.effectiveUntil ? service.effectiveUntil : t("noEnd"), service.effectiveUntil ? "date" : undefined], ["classificationSource", service.classificationSource], ["catalogVersion", service.catalogVersion, "code"]]],
  ]);
  const badge = (status: "unreviewed" | "approved" | "rejected") => <span className={cn("flex-none rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium", status === "approved" ? "border-accent-border bg-accent-surface text-text" : status === "rejected" ? "border-danger-border bg-danger-surface text-danger" : "border-warn/40 text-warn")}>{t(`statuses.${status}`)}</span>;
  const subtle = "cursor-pointer text-[13px] text-text-3 underline underline-offset-2 hover:text-text";
  return <section className="flex flex-col gap-5" aria-label={t("title")}>
    <header><h2 className="text-base font-medium">{t("title")}</h2><p className="mt-1 max-w-[70ch] text-[13px] text-text-3">{t("intro")}</p></header>
    {!canView ? <p className="banner banner-warn">{t("noView")}</p> : <>
      <div className="rounded-[10px] border border-border-soft bg-bg p-4"><div className="max-w-xs"><Field label={t("date")} hint={t("dateHint")}>{props => <input {...props} type="date" required className="field" value={date} disabled={approving} onChange={event => { setDate(event.target.value); setEditor(null); setReview(null); }} />}</Field></div></div>
      {!data ? <div role="status" aria-busy="true" aria-label={t("loading")} className="flex flex-col gap-3"><Skeleton className="h-5 w-48" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /></div> : data.error ? <div><p role="alert" className="banner banner-danger">{data.error}</p><Button className="mt-3" onClick={() => setRevision(value => value + 1)}>{t("retry")}</Button></div> : <>
        <Card className="flex flex-col gap-4 p-5" aria-label={t("profileTitle")}>
          <header className="flex items-start justify-between gap-4"><div><h3 className="text-base font-medium">{t("profileTitle")}</h3><p className="mt-0.5 text-[13px] text-text-3">{t(activeProfiles.length > 1 ? "profileAmbiguous" : !active ? "profileMissing" : active.reviewStatus === "approved" ? "profileApproved" : active.reviewStatus === "rejected" ? "profileRejected" : "profilePending")}</p></div>{active && badge(active.reviewStatus)}</header>
          {active && profileFacts(active)}
          {canManage && <div className="flex flex-wrap gap-3 border-t border-border-soft pt-4">{active?.reviewStatus !== "approved" && active && <Button onClick={() => startReview({ kind: "profile", value: active })}>{t("reviewProfile")}</Button>}<Button variant={active && active.reviewStatus !== "approved" ? "secondary" : "primary"} onClick={() => { setReview(null); setEditor({ kind: "profile", value: active ?? data.profiles.toSorted((a, b) => b.validFrom.localeCompare(a.validFrom))[0] ?? null }); }}>{t(active ? active.reviewStatus === "approved" ? "newPeriod" : "editProfile" : "createProfile")}</Button></div>}
          {data.profiles.length > 0 && <details className="group"><summary className={subtle}>{t("history")}</summary><ul className="mt-3 flex flex-col gap-2">{data.profiles.toSorted((a, b) => b.validFrom.localeCompare(a.validFrom)).map(profile => <li key={profile.id} className="rounded-[10px] border border-border-soft bg-bg p-3.5 text-[13.5px]"><div className="flex flex-wrap items-center justify-between gap-2"><span>{day(profile.validFrom)} → {profile.validUntil ? day(profile.validUntil) : t("noEnd")} · {t(`regimes.${profile.taxRegime}`)}{profile.validFrom > date && <span className="ml-2 text-text-3">({t("future")})</span>}</span>{badge(profile.reviewStatus)}</div><details className="mt-2"><summary className={subtle}>{t("reviewTitle")}</summary><div className="mt-3">{profileFacts(profile)}</div></details></li>)}</ul></details>}
        </Card>
        {company.issuesNfse !== false && <Card className="flex flex-col gap-4 p-5" aria-label={t("servicesTitle")}>
          <header className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0 flex-1"><h3 className="text-base font-medium">{t("servicesTitle")}</h3><p className="mt-0.5 max-w-[70ch] text-[13px] text-text-3">{t("serviceHint")}</p></div>{canManage && <Button variant="secondary" onClick={() => { setReview(null); setEditor({ kind: "service", value: null }); }}>{t("addService")}</Button>}</header>
          <div className="rounded-[10px] border border-border-soft bg-bg px-4 py-3 text-[13.5px]">{company.defaultServiceCode ? t("serviceDefault", { code: company.defaultServiceCode }) : t("noDefault")}</div>
          {active && company.defaultServiceCode && (() => { const status = resolveServiceState(data.services, company.defaultServiceCode, date, active.taxRegime); return status === "missing" || status === "ambiguous" ? <p className="banner banner-warn">{t(status === "missing" ? "serviceMissing" : "serviceAmbiguous")}</p> : null; })()}
          {data.services.length === 0 ? <p className="text-[13.5px] text-text-3">{t("serviceEmpty")}</p> : <ul className="flex flex-col gap-3">{data.services.map(service => <li key={service.id} className="flex flex-col gap-3 rounded-[10px] border border-border-soft bg-bg p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h4 className="break-words font-medium">{service.name}</h4><p className="mt-0.5 font-mono text-[12.5px] text-text-3">{service.serviceCode}</p></div>{badge(service.reviewStatus)}</div><details><summary className={subtle}>{t("reviewTitle")}</summary><div className="mt-3">{serviceFacts(service)}</div></details>{service.reviewStatus === "approved" ? <p className="border-t border-border-soft pt-3 text-[12.5px] text-text-3">{t("serviceImmutable")}</p> : canManage && <div className="flex flex-wrap gap-3 border-t border-border-soft pt-3"><Button aria-label={t("reviewServiceFor", { name: service.name })} onClick={() => startReview({ kind: "service", value: service })}>{t("reviewService")}</Button><Button variant="secondary" onClick={() => { setReview(null); setEditor({ kind: "service", value: service }); }}>{t("edit")}</Button></div>}</li>)}</ul>}
        </Card>}
        {canManage && editor?.kind === "profile" && <Card className="p-5"><CompanyFiscalProfileForm key={editor.value?.id ?? "new-profile"} company={company} profile={editor.value} onSaved={saved => refresh(saved.validFrom, saved.validUntil)} onCancel={() => setEditor(null)} /></Card>}
        {canManage && editor?.kind === "service" && <Card className="p-5"><CompanyServiceProfileForm key={editor.value?.id ?? "new-service"} company={company} profile={editor.value} date={date} onSaved={saved => refresh(saved.effectiveFrom, saved.effectiveUntil)} onCancel={() => setEditor(null)} /></Card>}
        {canManage && review && <Card variant="accent" className="flex flex-col gap-4 p-5" aria-label={t("reviewTitle")} aria-busy={approving}><div><h3 className="text-base font-medium">{t("reviewTitle")}</h3><p className="mt-0.5 text-[13px] text-text-3">{t("reviewHint")}</p></div>{review.kind === "profile" ? profileFacts(review.value) : serviceFacts(review.value)}<label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1" disabled={approving} checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} />{t("acknowledge")}</label>{approvalError && <p role="alert" className="banner banner-danger">{approvalError}</p>}<div className="flex flex-wrap gap-3"><Button variant="secondary" disabled={approving} onClick={() => setReview(null)}>{t("cancel")}</Button><Button variant="accent" disabled={!acknowledged} loading={approving} onClick={approve}>{t(review.kind === "profile" ? "approveProfile" : "approveService")}</Button></div></Card>}
      </>}
      <p className="text-[12.5px] text-text-4">{t("continueLater")}</p>
    </>}
  </section>;
}
