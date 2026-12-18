/**
 * Each company has its own environment: everything about one company lives under `/app/companies/<id>/…`.
 * Its notes, its issuing and its settings are reached only from there, so a note is never issued
 * (or looked up) on the wrong company by inattention. These helpers are the one place that knows the shape of those addresses.
 */

const SCOPED = /^\/app\/companies\/([^/?#]+)(\/[^?#]*)?$/;

/** The parts of a company address, or null for any other page (`/app/companies` itself is the list, not a company). */
export function parseCompanyPath(pathname: string): { companyId: string; rest: string } | null {
  const path = pathname.split(/[?#]/)[0].replace(/\/+$/, "");
  const match = SCOPED.exec(path);
  if (!match) return null;
  return { companyId: decodeURIComponent(match[1]), rest: match[2] ?? "" };
}

/** The address of a page of one company: `companyHref(id, "/invoices/new")`. */
export function companyHref(companyId: string, rest = ""): string {
  return `/app/companies/${encodeURIComponent(companyId)}${rest}`;
}

/** Where the company's settings (data, fiscal, certificate, issuing, accountant) are. Hash and tab are kept. */
export const companySettingsHref = (companyId: string, suffix = "") => companyHref(companyId, `/settings${suffix}`);

/** The company's notes pages. */
export const companyInvoicesHref = (companyId: string, suffix = "") => companyHref(companyId, `/invoices${suffix}`);
export const companyNfeHref = (companyId: string, suffix = "") => companyHref(companyId, `/nfe${suffix}`);

/** The pages that sat outside a company before (`/app/invoices`, `/app/nfe`…) and now live inside one. */
export const LEGACY_SECTIONS = ["invoices", "nfe", "products", "schedules", "customers"] as const;
export type LegacySection = (typeof LEGACY_SECTIONS)[number];

/** What the legacy `/app/<section>` address becomes inside a company, keeping the rest of the path and the query. */
export function legacyTarget(companyId: string, section: LegacySection, rest = "", search = ""): string {
  return `${companyHref(companyId, `/${section}${rest}`)}${search}`;
}
