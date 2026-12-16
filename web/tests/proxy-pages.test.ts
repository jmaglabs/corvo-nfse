import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy, resolveLocale } from "@/proxy";
import { DOC_SLUGS } from "@/lib/docs/registry";

const visit = (path: string, cookie?: string) =>
  proxy(new NextRequest(`https://notas.example.com${path}`, cookie ? { headers: { cookie } } : undefined));
const location = (response: ReturnType<typeof proxy>) => {
  const value = response.headers.get("location");
  return value ? new URL(value).pathname : null;
};
const isNotFound = (response: ReturnType<typeof proxy>) =>
  (response.headers.get("x-middleware-rewrite") ?? "").endsWith("/__not-found");

describe("no public pages", () => {
  it.each(["/", "/pt", "/en", "/pt/", "/signup"])("%s goes to the login screen", (path) => {
    const response = visit(path);
    expect(response.status).toBe(307);
    expect(location(response)).toBe("/login");
  });

  it.each([
    "/pt/pricing", "/pricing", "/pt/blog", "/blog", "/pt/api-docs", "/pt/start", "/en/integrations/stripe",
    "/pt/terms", "/privacy", "/pt/llms", "/nada", "/v1/invoices",
  ])("%s does not exist", (path) => {
    expect(isNotFound(visit(path))).toBe(true);
  });

  it.each(["/login", "/app", "/app/invoices", "/accept-invite", "/unsubscribe", "/mcp/authorize"])("keeps %s", (path) => {
    const response = visit(path);
    expect(response.status).toBe(200);
    expect(isNotFound(response)).toBe(false);
  });
});

describe("API manual addresses", () => {
  it.each(DOC_SLUGS.flatMap((slug) => [`/pt/docs/${slug}`, `/en/docs/${slug}`]))("serves %s", (path) => {
    const response = visit(path);
    expect(location(response)).toBeNull();
    expect(isNotFound(response)).toBe(false);
  });

  it("adds the language to an address without one", () => {
    expect(location(visit("/docs"))).toBe("/pt/docs");
    expect(location(visit("/docs/webhooks", "NEXT_LOCALE=en"))).toBe("/en/docs/webhooks");
  });

  it("answers 404 for an unknown page", () => {
    expect(isNotFound(visit("/pt/docs/nada"))).toBe(true);
    expect(isNotFound(visit("/docs/a/b"))).toBe(true);
  });

  it("accepts only a served language from the cookie", () => {
    expect(resolveLocale("//evil.example")).toBe("pt");
    expect(location(visit("/docs", "NEXT_LOCALE=//evil.example"))).toBe("/pt/docs");
  });
});
