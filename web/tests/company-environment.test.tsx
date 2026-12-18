// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CompanyShortcuts } from "@/components/dashboard/company-shortcuts";
import { LegacyRedirect, companyEntryHref, pickedPage } from "@/components/dashboard/legacy-redirect";
import { Sidebar } from "@/components/dashboard/sidebar";
import { CompanyScopeProvider } from "@/lib/company-context";
import messages from "@/messages/en.json";
import type { Company } from "@/lib/types";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(), pathname: "/app", list: vi.fn(), get: vi.fn(), invoiceGet: vi.fn(),
}));

vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname, useRouter: () => ({ replace: mocks.replace, push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ status: "authenticated", isAuthenticated: true, isLoading: false, tenantId: "t1", fiscalEnvironment: "test", can: () => true, refreshSession: vi.fn() }),
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  billing: { plan: vi.fn().mockResolvedValue(null) },
  companies: { list: mocks.list, get: mocks.get },
  invoices: { get: mocks.invoiceGet },
}));

const company = (over: Partial<Company> = {}) => ({ id: "c1", legalName: "Acme Ltda", tradeName: "Acme", taxId: "11222333000181", issuesNfse: true, issuesNfe: true, ...over }) as Company;
const wrap = (node: React.ReactNode) => <NextIntlClientProvider locale="en" messages={messages}>{node}</NextIntlClientProvider>;
const hrefs = () => screen.getAllByRole("link").map((link) => link.getAttribute("href"));

beforeEach(() => {
  mocks.replace.mockReset(); mocks.list.mockReset(); mocks.get.mockReset(); mocks.invoiceGet.mockReset();
  mocks.pathname = "/app";
  vi.stubGlobal("location", { ...window.location, search: "" });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("sidebar inside a company", () => {
  it("shows only that company's pages and a way back", async () => {
    mocks.pathname = "/app/companies/c1/invoices";
    mocks.get.mockResolvedValue(company());
    render(wrap(<CompanyScopeProvider pathname={mocks.pathname}><Sidebar activePath={mocks.pathname} open onClose={() => undefined} /></CompanyScopeProvider>));
    await screen.findByText("Acme");
    const links = hrefs();
    expect(links).toEqual(expect.arrayContaining(["/app/companies/c1", "/app/companies/c1/invoices", "/app/companies/c1/nfe", "/app/companies/c1/customers", "/app/companies/c1/settings", "/app/companies"]));
    expect(links).not.toContain("/app/webhooks");
    expect(links).not.toContain("/app/customers");
    expect(links).not.toContain("/app/invoices");
    expect(screen.getByTestId("company-card").textContent).toContain("11.222.333/0001-81");
  });

  it("hides the note type the company does not issue", async () => {
    mocks.pathname = "/app/companies/c1";
    mocks.get.mockResolvedValue(company({ issuesNfe: false }));
    render(wrap(<CompanyScopeProvider pathname={mocks.pathname}><Sidebar activePath={mocks.pathname} open onClose={() => undefined} /></CompanyScopeProvider>));
    await screen.findByText("Acme");
    expect(hrefs()).not.toContain("/app/companies/c1/nfe");
    expect(hrefs()).toContain("/app/companies/c1/invoices");
  });

  it("keeps the account menu free of notes outside a company", () => {
    render(wrap(<CompanyScopeProvider pathname="/app"><Sidebar activePath="/app" open onClose={() => undefined} /></CompanyScopeProvider>));
    expect(hrefs()).toEqual(expect.arrayContaining(["/app/companies", "/app/webhooks"]));
    expect(hrefs()).not.toContain("/app/invoices");
    expect(hrefs()).not.toContain("/app/nfe");
    expect(hrefs()).not.toContain("/app/customers");
  });
});

describe("company shortcuts on the account overview", () => {
  it("links each company to its own environment", async () => {
    mocks.list.mockResolvedValue({ items: [company(), company({ id: "c2", legalName: "Beta SA", tradeName: "" })], hasMore: false, nextCursor: null });
    render(wrap(<CompanyShortcuts />));
    await screen.findByTestId("company-shortcuts");
    expect(hrefs()).toEqual(expect.arrayContaining(["/app/companies/c1", "/app/companies/c2"]));
  });

  it("shows nothing without companies", async () => {
    mocks.list.mockResolvedValue({ items: [], hasMore: false, nextCursor: null });
    render(wrap(<CompanyShortcuts />));
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());
    expect(screen.queryByTestId("company-shortcuts")).toBeNull();
  });
});

describe("old addresses", () => {
  it("send a note to the company that issued it", async () => {
    mocks.pathname = "/app/invoices/inv-9";
    mocks.invoiceGet.mockResolvedValue({ id: "inv-9", companyId: "c7" });
    render(wrap(<LegacyRedirect section="invoices" />));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/app/companies/c7/invoices/inv-9"));
  });

  it("send a page without a note straight into the only company", async () => {
    mocks.pathname = "/app/invoices/new";
    mocks.list.mockResolvedValue({ items: [company()], hasMore: false, nextCursor: null });
    render(wrap(<LegacyRedirect section="invoices" />));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/app/companies/c1/invoices/new"));
  });

  it("send the old customers page into the only company", async () => {
    mocks.pathname = "/app/customers";
    mocks.list.mockResolvedValue({ items: [company()], hasMore: false, nextCursor: null });
    render(wrap(<LegacyRedirect section="customers" />));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/app/companies/c1/customers"));
  });

  it("ask which company when there are several, never guessing", async () => {
    mocks.pathname = "/app/nfe";
    mocks.list.mockResolvedValue({ items: [company(), company({ id: "c2" })], hasMore: false, nextCursor: null });
    render(wrap(<LegacyRedirect section="nfe" />));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/app/companies?pick=nfe"));
  });

  it("only accepts known pages to open after the company is picked", () => {
    expect(pickedPage("invoices/new")).toBe("invoices/new");
    expect(pickedPage("customers")).toBe("customers");
    expect(pickedPage("https://evil.example")).toBeNull();
    expect(pickedPage(null)).toBeNull();
    expect(companyEntryHref("c2", "nfe/new")).toBe("/app/companies/c2/nfe/new");
    expect(companyEntryHref("c2", null)).toBe("/app/companies/c2");
  });
});
