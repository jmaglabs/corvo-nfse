// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminSignupsPage from "@/app/(dashboard)/app/admin/signups/page";
import type { PlatformSignup } from "@/lib/platform-admin";
import messages from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ signups: vi.fn(), decide: vi.fn() }));
vi.mock("@/lib/platform-admin", async (original) => ({
  ...(await original<typeof import("@/lib/platform-admin")>()),
  platformAdmin: { signups: mocks.signups, decideSignup: mocks.decide },
}));

const ana: PlatformSignup = { id: "u-1", email: "ana@example.com", name: "Ana Souza", status: "pending", createdAt: "2026-12-01T12:00:00Z" };
const t = messages.Admin.signups;
const renderPage = () => render(<NextIntlClientProvider locale="en" messages={messages}><AdminSignupsPage /></NextIntlClientProvider>);
// The table renders a desktop and a mobile layout, so take the first of each button.
const button = (name: string) => screen.getAllByRole("button", { name })[0];

beforeEach(() => { vi.clearAllMocks(); mocks.signups.mockResolvedValue([ana]); mocks.decide.mockResolvedValue({ id: "u-1" }); });
afterEach(cleanup);

describe("admin sign-ups", () => {
  it("approves a request and takes it off the list", async () => {
    renderPage();
    await waitFor(() => expect(screen.getAllByText(ana.email).length).toBeGreaterThan(0));
    fireEvent.click(button(t.approve));
    await waitFor(() => expect(screen.getByText(t.empty)).toBeTruthy());
    expect(mocks.decide).toHaveBeenCalledWith("u-1", "approve");
  });

  it("keeps a refused request listed, with only the approve button", async () => {
    renderPage();
    await waitFor(() => expect(screen.getAllByText(ana.email).length).toBeGreaterThan(0));
    fireEvent.click(button(t.reject));
    await waitFor(() => expect(screen.queryByRole("button", { name: t.reject })).toBeNull());
    expect(mocks.decide).toHaveBeenCalledWith("u-1", "reject");
    expect(button(t.approve)).toBeTruthy();
  });
});
