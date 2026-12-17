// @vitest-environment jsdom
import { useEffect } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CompanyDetailPage from "@/app/(dashboard)/app/companies/[id]/settings/page";
import messages from "@/messages/en.json";

const state = vi.hoisted(() => ({ permissions: new Set<string>(), company: {} as Record<string, unknown>, ie: null as string | null }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "c1" }), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ can: (permission: string) => state.permissions.has(permission), fiscalEnvironment: "test" }) }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  companies: { get: async () => state.company },
  certificates: { list: async () => ({ items: [], hasMore: false, nextCursor: null }) },
  collectAll: async () => [],
}));
vi.mock("@/lib/use-scroll-to-hash", () => ({ useScrollToHash: () => undefined }));
vi.mock("@/components/companies/external-import-card", () => ({ ExternalImportCard: () => null }));
vi.mock("@/components/companies/nfe-settings-form", () => ({
  NfeSettingsForm: ({ canManage, onSettings }: { canManage: boolean; onSettings?: (value: { stateRegistration: string | null }) => void }) => {
    useEffect(() => { onSettings?.({ stateRegistration: state.ie }); }, [onSettings]);
    return <div>nfe-section manage={String(canManage)}</div>;
  },
}));
vi.mock("@/components/dashboard/company-form", () => ({ CompanyForm: () => null }));
vi.mock("@/components/companies/dps-sequence-card", () => ({ DpsSequenceCard: () => null }));
vi.mock("@/components/companies/accountant-package-card", () => ({ AccountantPackageCard: () => null }));
vi.mock("@/components/dashboard/certificate-upload", () => ({ CertificateUpload: () => null }));
vi.mock("@/components/dashboard/company-fiscal-guide", () => ({ CompanyFiscalGuide: () => null }));
vi.mock("@/components/dashboard/company-fiscal-setup", () => ({ CompanyFiscalSetup: () => <div>fiscal-setup</div> }));
vi.mock("@/components/companies/municipality-agreement-notice", () => ({ MunicipalityAgreementNotice: () => null }));

const renderPage = async () => {
  render(<NextIntlClientProvider locale="en" messages={messages}><CompanyDetailPage /></NextIntlClientProvider>);
  await screen.findByText("Acme Ltda");
};

beforeEach(() => {
  state.ie = null;
  state.permissions = new Set(["nfse.companies.view", "nfe.documents.view", "nfe.documents.manage"]);
  state.company = { id: "c1", legalName: "Acme Ltda", tradeName: "Acme", taxId: "11222333000181", status: "ready", environment: "test", municipalityCode: "3550308", address: { city: "São Paulo", state: "SP" }, taxRegime: "simples", municipalReg: "", defaultServiceCode: "", setupGaps: [] };
});
afterEach(() => { cleanup(); window.history.replaceState(null, "", "/"); });

const tabNames = () => screen.getAllByRole("tab").map((tab) => tab.textContent);
const visiblePanel = () => screen.getByRole("tabpanel");

describe("Company page tabs", () => {
  it("shows one tab per section and only the first one's content", async () => {
    state.permissions = new Set(["nfse.companies.view", "nfse.companies.manage", "nfse.certificates.view", "nfe.documents.view"]);
    await renderPage();
    expect(tabNames()).toEqual(["Company details", "Tax setup", "Digital certificate", "Issuing and numbering", "Accounting", "Danger zone"]);
    expect(screen.getByRole("tab", { name: "Company details" }).getAttribute("aria-selected")).toBe("true");
    expect(within(visiblePanel()).getByText("Acme Ltda")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete company" })).toBeNull();
  });

  it("does not create tabs for sections the member cannot use", async () => {
    state.permissions = new Set(["nfse.companies.view"]);
    state.company = { ...state.company, issuesNfse: false, issuesNfe: false };
    await renderPage();
    expect(tabNames()).toEqual(["Company details", "Tax setup", "Accounting"]);
  });

  it("switches tab on click, keeps it in the URL and moves with the arrow keys", async () => {
    state.permissions = new Set(["nfse.companies.view", "nfse.companies.manage"]);
    await renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "Danger zone" }));
    expect(within(visiblePanel()).getByRole("button", { name: "Delete company" })).toBeTruthy();
    expect(window.location.search).toBe("?tab=danger");
    fireEvent.keyDown(screen.getByRole("tab", { name: "Danger zone" }), { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Company details" }).getAttribute("aria-selected")).toBe("true");
  });

  it("opens the tab named in the URL", async () => {
    window.history.replaceState(null, "", "/?tab=accounting");
    await renderPage();
    expect(screen.getByRole("tab", { name: "Accounting" }).getAttribute("aria-selected")).toBe("true");
  });

  it("opens the tab that holds an old #anchor link", async () => {
    state.permissions = new Set(["nfse.companies.view", "nfse.certificates.view"]);
    window.history.replaceState(null, "", "/#certificado");
    await renderPage();
    expect(screen.getByRole("tab", { name: "Digital certificate" }).getAttribute("aria-selected")).toBe("true");
  });

  it("falls back to the first tab when the named tab is not allowed", async () => {
    state.permissions = new Set(["nfse.companies.view"]);
    window.history.replaceState(null, "", "/?tab=danger");
    await renderPage();
    expect(screen.getByRole("tab", { name: "Company details" }).getAttribute("aria-selected")).toBe("true");
  });
});

describe("Company page layout", () => {
  const ids: Record<string, string> = { "Company details": "data", "Tax setup": "fiscal", "Issuing and numbering": "issuing", Accounting: "accounting", "Danger zone": "danger" };
  const panel = (name: string) => document.getElementById(`company-panel-${ids[name]}`) as HTMLElement;
  it("groups the page in labelled sections", async () => {
    state.permissions = new Set(["nfse.companies.view", "nfse.companies.manage", "nfe.documents.view"]);
    await renderPage();
    for (const name of ["Company details", "Tax setup", "Issuing and numbering", "Accounting", "Danger zone"]) {
      expect(panel(name).getAttribute("role")).toBe("tabpanel");
    }
  });

  it("keeps only Edit in the header and moves Delete to the danger zone", async () => {
    state.permissions = new Set(["nfse.companies.view", "nfse.companies.manage"]);
    await renderPage();
    const header = document.querySelector("header") as HTMLElement;
    expect(within(header).queryByRole("button", { name: "Delete company" })).toBeNull();
    expect(within(header).getByRole("button", { name: "Edit company" })).toBeTruthy();
    expect(within(panel("Danger zone")).getByRole("button", { name: "Delete company", hidden: true })).toBeTruthy();
  });

  it("hides the danger zone from a member who cannot manage companies", async () => {
    state.permissions = new Set(["nfse.companies.view"]);
    await renderPage();
    expect(document.getElementById("company-panel-danger")).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete company", hidden: true })).toBeNull();
  });
});
