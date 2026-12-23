// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import InvoicesPage from "@/app/(dashboard)/app/companies/[id]/invoices/page";
import messages from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ invoices: vi.fn(), counts: vi.fn(), schedules: vi.fn(), companies: vi.fn(), filter: null as string | null }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "c1" }), useSearchParams: () => new URLSearchParams(mocks.filter ? { filter: mocks.filter } : {}) }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ can: () => true, fiscalEnvironment: "live" }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ error: vi.fn(), success: vi.fn() }) }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  invoices: { list: mocks.invoices, counts: mocks.counts },
  schedules: { list: mocks.schedules },
  companies: { list: mocks.companies, get: async () => ({ id: "c1", legalName: "Acme Ltda", tradeName: "", taxId: "11222333000181" }) },
}));

const invoice = (id: string, name: string, status: string) => ({ id, customerName: name, amount: 100, status, createdAt: "2026-10-16T12:00:00.000Z", externalId: null });
const counts = (over: Record<string, number> = {}, scheduled = 0) => {
  const byStatus = { queued: scheduled, processing: 0, authorized: 0, rejected: 0, retry_pending: 0, reconciliation_required: 0, manual_review: 0, failed: 0, cancelling: 0, cancelled: 0, ...over };
  return { total: Object.values(byStatus).reduce((sum, n) => sum + n, 0), scheduled, byStatus };
};
type Row = ReturnType<typeof invoice>;
/** Answers like the API: only the asked status. */
const answer = (rows: Row[]) => async (params: { status?: string; scheduled?: boolean }) => ({ items: params.scheduled ? [] : rows.filter((r) => !params.status || r.status === params.status), hasMore: false, nextCursor: null });
const schedule = { id: "s1", kind: "recurring", frequency: "MONTHLY", status: "active", pauseReason: null, companyId: "c1", anchorOn: "2026-11-09", nextRunOn: "2026-11-09", endsOn: null, attempts: 0, lastRunOn: null, invoice: { amount: 150 }, createdAt: "2026-11-06T15:00:00.000Z" };
const renderPage = () => render(<NextIntlClientProvider locale="en" messages={messages}><InvoicesPage /></NextIntlClientProvider>);

beforeEach(() => {
  vi.clearAllMocks(); mocks.filter = null;
  mocks.invoices.mockImplementation(answer([invoice("a", "Padaria Estrela", "authorized"), invoice("b", "Oficina Sol", "cancelled")]));
  mocks.counts.mockResolvedValue(counts({ authorized: 932, cancelled: 41 }, 3));
  mocks.schedules.mockResolvedValue({ items: [schedule], hasMore: false, nextCursor: null });
  mocks.companies.mockResolvedValue({ items: [{ id: "c1", legalName: "Acme Ltda", tradeName: "", taxId: "11222333000181" }], hasMore: false, nextCursor: null });
});
afterEach(cleanup);

describe("notes list filters", () => {
  it("filters by where the note came from, asking the API", async () => {
    renderPage();
    await screen.findAllByText("Padaria Estrela");
    fireEvent.change(screen.getByLabelText("Filter by source"), { target: { value: "integration" } });
    await waitFor(() => expect(mocks.invoices).toHaveBeenLastCalledWith(expect.objectContaining({ origin: "integration" }), expect.anything()));
  });

  it("offers the spreadsheet import next to the new note button", async () => {
    renderPage();
    await screen.findAllByText("Padaria Estrela");
    expect(screen.getByRole("link", { name: /import spreadsheet/i }).getAttribute("href")).toBe("/app/companies/c1/invoices/import");
    expect(screen.getByRole("link", { name: /new invoice|new note/i }).getAttribute("href")).toBe("/app/companies/c1/invoices/new");
  });

  it("Cancelled shows only the cancelled notes", async () => {
    renderPage();
    await screen.findAllByText("Padaria Estrela");
    fireEvent.click(screen.getByRole("button", { name: /Cancelled/ }));
    await waitFor(() => expect(screen.queryAllByText("Padaria Estrela")).toHaveLength(0));
    expect((await screen.findAllByText("Oficina Sol")).length).toBeGreaterThan(0);
    expect(mocks.invoices).toHaveBeenLastCalledWith(expect.objectContaining({ status: "cancelled", companyId: "c1" }), expect.anything());
  });

  it("each tab shows the total of the company, not of the loaded notes", async () => {
    renderPage();
    expect(await screen.findByRole("button", { name: "All976" })).toBeTruthy();
    for (const name of ["Authorized932", "Cancelled41", "Scheduled3", "Rejected0"]) expect(screen.getByRole("button", { name })).toBeTruthy();
    expect(mocks.counts).toHaveBeenLastCalledWith({ companyId: "c1" }, expect.anything());
    expect(await screen.findByText("Showing 2 of 976 invoices.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Filter by source"), { target: { value: "external" } });
    await waitFor(() => expect(mocks.counts).toHaveBeenLastCalledWith({ companyId: "c1", origin: "external" }, expect.anything()));
  });

  it("Load more goes on inside the chosen status", async () => {
    renderPage();
    await screen.findAllByText("Padaria Estrela");
    mocks.invoices.mockImplementation(async ({ cursor }: { cursor?: string }) => cursor
      ? { items: [invoice("old", "Nota Antiga", "cancelled")], hasMore: false, nextCursor: null }
      : { items: [invoice("b", "Oficina Sol", "cancelled")], hasMore: true, nextCursor: "next" });
    fireEvent.click(screen.getByRole("button", { name: /Cancelled/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
    expect((await screen.findAllByText("Nota Antiga")).length).toBeGreaterThan(0);
    expect(mocks.invoices).toHaveBeenLastCalledWith(expect.objectContaining({ status: "cancelled", cursor: "next" }), undefined);
  });

  it("shows no number at all when the totals cannot be read", async () => {
    mocks.counts.mockRejectedValue(new Error("down"));
    renderPage();
    await screen.findAllByText("Padaria Estrela");
    expect(screen.getByRole("button", { name: "Authorized" })).toBeTruthy();
    expect(screen.getByText("Showing 2 invoices.")).toBeTruthy();
  });

  it("Scheduled shows the schedules, with their controls, instead of the notes", async () => {
    renderPage();
    await screen.findAllByText("Padaria Estrela");
    fireEvent.click(screen.getByRole("button", { name: /Scheduled/ }));
    expect(await screen.findByTestId("schedule-s1")).toBeTruthy();
    expect(screen.queryAllByText("Padaria Estrela")).toHaveLength(0);
    expect(mocks.invoices).toHaveBeenLastCalledWith(expect.objectContaining({ scheduled: true }), expect.anything());
    expect(screen.queryByRole("button", { name: "New schedule" })).toBeNull();
  });

  it("opens on Scheduled when the link says so (old e-mail links land here)", async () => {
    mocks.filter = "scheduled";
    renderPage();
    expect(await screen.findByTestId("schedule-s1")).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("button", { name: /Scheduled/ }).getAttribute("aria-pressed")).toBe("true"));
  });

  it("the schedules are not loaded while another filter is open", async () => {
    renderPage();
    await screen.findAllByText("Padaria Estrela");
    expect(mocks.schedules).not.toHaveBeenCalled();
  });
});

describe("manual review filter", () => {
  it("warns that notes need a decision and opens the filter from the banner", async () => {
    mocks.invoices.mockImplementation(answer([invoice("r1", "Bar Lua", "manual_review"), invoice("r2", "Café Mar", "manual_review"), invoice("a1", "Padaria Estrela", "authorized")]));
    mocks.counts.mockResolvedValue(counts({ manual_review: 2, authorized: 1 }));
    renderPage();
    expect(await screen.findByText("2 invoices need your decision")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review and resolve" }));
    expect(await screen.findByRole("button", { name: "Retry all 2" })).toBeTruthy();
    expect(screen.queryByText("2 invoices need your decision")).toBeNull();
  });

  it("reads every invoice in manual review from the API and offers the batch actions", async () => {
    renderPage();
    await screen.findAllByText("Padaria Estrela");
    mocks.invoices.mockResolvedValue({ items: [invoice("r1", "Bar Lua", "manual_review"), invoice("r2", "Café Mar", "manual_review")], hasMore: false, nextCursor: null });

    fireEvent.click(screen.getByRole("button", { name: /Manual review/ }));

    expect(await screen.findByRole("button", { name: "Retry all 2" })).toBeTruthy();
    expect(mocks.invoices).toHaveBeenLastCalledWith(expect.objectContaining({ status: "manual_review" }), expect.anything());
    expect(screen.queryAllByText("Padaria Estrela")).toHaveLength(0);
  });
});
