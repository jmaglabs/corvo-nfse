// @vitest-environment jsdom
import { useEffect } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CompanyDetailPage from "@/app/(dashboard)/app/companies/[id]/page";
import messages from "@/messages/en.json";

const state = vi.hoisted(() => ({ permissions: new Set<string>(), company: {} as Record<string, unknown>, ie: null as string | null }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "c1" }), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ can: (permission: string) => state.permissions.has(permission), fiscalEnvironment: "test" }) }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  companies: { get: async () => state.company },
  certificates: { list: async () => ({ items: [], hasMore: false, nextCursor: null }) },
  collectAll: async () => [],
}));
vi.mock("@/lib/use-scroll-to-hash", () => ({ useScrollToHash: () => undefined }));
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
afterEach(cleanup);

describe("Company page layout", () => {
  it("groups the page in labelled sections", async () => {
    state.permissions = new Set(["nfse.companies.view", "nfse.companies.manage", "nfe.documents.view"]);
    await renderPage();
    for (const name of ["Company details", "Tax setup", "Issuing and numbering", "Accounting", "Danger zone"]) {
      expect(screen.getByRole("region", { name })).toBeTruthy();
    }
  });

  it("keeps only Edit in the header and moves Delete to the danger zone", async () => {
    state.permissions = new Set(["nfse.companies.view", "nfse.companies.manage"]);
    await renderPage();
    const header = document.querySelector("header") as HTMLElement;
    expect(within(header).queryByRole("button", { name: "Delete company" })).toBeNull();
    expect(within(header).getByRole("button", { name: "Edit company" })).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Danger zone" })).getByRole("button", { name: "Delete company" })).toBeTruthy();
  });

  it("hides the danger zone from a member who cannot manage companies", async () => {
    state.permissions = new Set(["nfse.companies.view"]);
    await renderPage();
    expect(screen.queryByRole("region", { name: "Danger zone" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete company" })).toBeNull();
  });
});
