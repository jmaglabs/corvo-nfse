"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { companies } from "@/lib/api";
import { parseCompanyPath } from "@/lib/company-scope";
import { useAuth } from "@/lib/auth";
import type { Company } from "@/lib/types";

export type CompanyScope =
  | { status: "none"; companyId: null; company: null }
  | { status: "loading"; companyId: string; company: null }
  | { status: "ready"; companyId: string; company: Company }
  | { status: "missing"; companyId: string; company: null };

/** Fired by a page that changed the company (name, CNPJ, status), so the shell reads it again. */
export const COMPANY_CHANGED_EVENT = "corvo:company-changed";

const NONE: CompanyScope = { status: "none", companyId: null, company: null };
const Context = createContext<CompanyScope>(NONE);

/**
 * The company whose environment the person is in, read from the address (`/app/companies/<id>/…`).
 * Nothing is remembered between pages: the address is the only source, so what the screen shows
 * can never differ from the company it was opened on.
 */
export function CompanyScopeProvider({ pathname, children }: { pathname: string; children: ReactNode }) {
  const { tenantId, fiscalEnvironment, isAuthenticated } = useAuth();
  const companyId = parseCompanyPath(pathname)?.companyId ?? null;
  const key = companyId ? `${tenantId}:${fiscalEnvironment}:${companyId}` : null;
  const [loaded, setLoaded] = useState<{ key: string; company: Company | null } | null>(null);
  const [revision, setRevision] = useState(0);

  // The settings page announces a saved change so the name and CNPJ shown on every page stay right.
  useEffect(() => {
    const reload = () => setRevision((value) => value + 1);
    window.addEventListener(COMPANY_CHANGED_EVENT, reload);
    return () => window.removeEventListener(COMPANY_CHANGED_EVENT, reload);
  }, []);

  useEffect(() => {
    if (!companyId || !key || !isAuthenticated) return;
    const abort = new AbortController();
    companies.get(companyId, abort.signal)
      .then((company) => { if (!abort.signal.aborted) setLoaded({ key, company }); })
      .catch(() => { if (!abort.signal.aborted) setLoaded({ key, company: null }); });
    return () => abort.abort();
  }, [companyId, key, revision, isAuthenticated]);

  let value: CompanyScope = NONE;
  if (companyId) {
    const current = loaded?.key === key ? loaded : null;
    value = !current ? { status: "loading", companyId, company: null } : current.company ? { status: "ready", companyId, company: current.company } : { status: "missing", companyId, company: null };
  }
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useCompanyScope = () => useContext(Context);
