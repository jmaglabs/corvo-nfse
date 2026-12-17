// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExternalImportCard } from "@/components/companies/external-import-card";
import { ApiError } from "@/lib/api";
import type { ExternalImport } from "@/lib/external-import";
import messages from "@/messages/pt.json";

const mocks = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), sync: vi.fn() }));
vi.mock("@/lib/api", async (original) => {
  const api = await original<typeof import("@/lib/api")>();
  return { ...api, companies: { ...api.companies, externalImport: mocks.get, setExternalImport: mocks.set, syncExternalImport: mocks.sync } };
});

const view = (over: Partial<ExternalImport> = {}): ExternalImport => ({ available: true, enabled: false, from: null, certificateReady: true, lastRunAt: null, lastError: null, imported: 0, pending: 0, ...over });
const wrap = (canManage = true) => render(<NextIntlClientProvider locale="pt" messages={messages}><ExternalImportCard companyId="c1" canManage={canManage} /></NextIntlClientProvider>);

beforeEach(() => { vi.clearAllMocks(); mocks.get.mockResolvedValue(view()); });
afterEach(cleanup);

describe("ExternalImportCard", () => {
  it("explains the import and asks for the start date while it is off", async () => {
    wrap();
    await screen.findByText("Notas emitidas por fora");
    screen.getByLabelText("Importar a partir de");
    screen.getByRole("button", { name: "Ativar importação" });
    expect(screen.queryByText(/certificado A1 desta empresa/)).toBeNull();
  });

  it("warns when the company has no certificate yet", async () => {
    mocks.get.mockResolvedValue(view({ certificateReady: false }));
    wrap();
    await screen.findByText(/certificado A1 desta empresa/);
  });

  it("stays hidden in the test environment", async () => {
    mocks.get.mockResolvedValue(view({ available: false }));
    wrap();
    await waitFor(() => expect(mocks.get).toHaveBeenCalled());
    expect(screen.queryByTestId("external-import-card")).toBeNull();
  });

  it("does not turn on without a date, and not with a day in the future", async () => {
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: "Ativar importação" }));
    await screen.findByText("Escolha a data inicial.");
    fireEvent.change(screen.getByLabelText("Importar a partir de"), { target: { value: "2999-01-01" } });
    // The browser blocks a date past `max` by itself; the check in the code is the second line of defence.
    fireEvent.submit(screen.getByRole("button", { name: "Ativar importação" }).closest("form")!);
    await screen.findByText("A data inicial não pode ser no futuro.");
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("turns the import on from the chosen day and shows how it goes", async () => {
    mocks.set.mockResolvedValue(view({ enabled: true, from: "2026-10-01" }));
    wrap();
    fireEvent.change(await screen.findByLabelText("Importar a partir de"), { target: { value: "2026-10-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Ativar importação" }));
    await screen.findByText("Importando notas emitidas desde 01/10/2026.");
    expect(mocks.set).toHaveBeenCalledWith("c1", { enabled: true, from: "2026-10-01" });
    screen.getByText("ainda não leu");
    screen.getByRole("button", { name: "Sincronizar agora" });
  });

  it("shows the totals, the notes waiting and the last error", async () => {
    mocks.get.mockResolvedValue(view({ enabled: true, from: "2026-10-01", imported: 12, pending: 3, lastRunAt: "2026-12-10T14:00:00.000Z", lastError: "x" }));
    wrap();
    await screen.findByText("Importando notas emitidas desde 01/10/2026.");
    screen.getByText("12");
    screen.getByText("Aguardando leitura");
    screen.getByText(/A última leitura deu erro/);
  });

  it("asks for a read now and can turn the import off", async () => {
    mocks.get.mockResolvedValue(view({ enabled: true, from: "2026-10-01" }));
    mocks.sync.mockResolvedValue(view({ enabled: true, from: "2026-10-01" }));
    mocks.set.mockResolvedValue(view());
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: "Sincronizar agora" }));
    await screen.findByText(/Leitura pedida/);
    expect(mocks.sync).toHaveBeenCalledWith("c1");
    fireEvent.click(screen.getByRole("button", { name: "Desligar importação" }));
    await screen.findByText(/Importação desligada/);
    expect(mocks.set).toHaveBeenCalledWith("c1", { enabled: false });
    screen.getByRole("button", { name: "Ativar importação" });
  });

  it("shows the error when saving fails", async () => {
    mocks.set.mockRejectedValue(new ApiError(500, "boom"));
    wrap();
    fireEvent.change(await screen.findByLabelText("Importar a partir de"), { target: { value: "2026-10-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Ativar importação" }));
    await screen.findByRole("alert");
  });

  it("shows no buttons to someone who cannot manage companies", async () => {
    wrap(false);
    await screen.findByText("Notas emitidas por fora");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
