// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ApiKeysPage from "@/app/(dashboard)/app/api-keys/page";
import messages from "@/messages/en.json";
import { CLOUD_DEFAULT_CONFIG } from "@/lib/deployment-config";
import { DeploymentConfigProvider } from "@/lib/deployment-config-context";

const mocks = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiKeys: { list: mocks.list, create: vi.fn(), delete: vi.fn() },
}));

const config = { ...CLOUD_DEFAULT_CONFIG, publicApiUrl: "https://api.minhaempresa.com.br" };
const renderPage = () => render(<NextIntlClientProvider locale="en" messages={messages}><DeploymentConfigProvider config={config}><ApiKeysPage /></DeploymentConfigProvider></NextIntlClientProvider>);

beforeEach(() => { vi.clearAllMocks(); mocks.list.mockResolvedValue({ items: [], hasMore: false, nextCursor: null }); });
afterEach(cleanup);

describe("API keys page", () => {
  it("links to the API documentation next to the create button", async () => {
    renderPage();
    const link = await screen.findByRole("link", { name: "API documentation" });
    expect(link.getAttribute("href")).toBe("/en/docs");
    expect(screen.getByRole("button", { name: "Create key" })).toBeTruthy();
  });
});
