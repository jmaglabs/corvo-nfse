import { describe, expect, it } from "vitest";
import { companyHref, companyInvoicesHref, companyNfeHref, companySettingsHref, legacyTarget, parseCompanyPath } from "@/lib/company-scope";

describe("parseCompanyPath", () => {
  it("reads the company and the rest of a company address", () => {
    expect(parseCompanyPath("/app/companies/c1")).toEqual({ companyId: "c1", rest: "" });
    expect(parseCompanyPath("/app/companies/c1/invoices/new")).toEqual({ companyId: "c1", rest: "/invoices/new" });
    expect(parseCompanyPath("/app/companies/c1/nfe/?x=1#y")).toEqual({ companyId: "c1", rest: "/nfe" });
  });
  it("treats the companies list and other pages as outside any company", () => {
    expect(parseCompanyPath("/app/companies")).toBeNull();
    expect(parseCompanyPath("/app/invoices")).toBeNull();
    expect(parseCompanyPath("/app")).toBeNull();
  });
});

describe("company addresses", () => {
  it("builds every address inside the company", () => {
    expect(companyHref("c1")).toBe("/app/companies/c1");
    expect(companyHref("c 1", "/products")).toBe("/app/companies/c%201/products");
    expect(companyInvoicesHref("c1", "/import")).toBe("/app/companies/c1/invoices/import");
    expect(companyNfeHref("c1")).toBe("/app/companies/c1/nfe");
    expect(companySettingsHref("c1", "?tab=fiscal#fiscal")).toBe("/app/companies/c1/settings?tab=fiscal#fiscal");
  });
  it("moves a legacy address into the company keeping path and query", () => {
    expect(legacyTarget("c1", "invoices", "/abc", "?x=1")).toBe("/app/companies/c1/invoices/abc?x=1");
    expect(legacyTarget("c1", "products")).toBe("/app/companies/c1/products");
  });
  it("round-trips through parseCompanyPath", () => {
    expect(parseCompanyPath(companyHref("a/b", "/nfe"))).toEqual({ companyId: "a/b", rest: "/nfe" });
  });
});
