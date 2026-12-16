import { afterEach, expect, it, vi } from "vitest";
import { requireSession } from "@/lib/require-session";

const state = vi.hoisted(() => ({ cookies: [] as { name: string; value: string }[] }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => state.cookies }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));

afterEach(() => { state.cookies = []; vi.unstubAllGlobals(); });

it("sends a visitor without a session to login, coming back to the same page", async () => {
  await expect(requireSession("/pt/docs/webhooks")).rejects.toThrow("redirect:/login?mode=login&next=%2Fpt%2Fdocs%2Fwebhooks");
});

it("rejects an expired session", async () => {
  state.cookies = [{ name: "gf_session_dev", value: "old" }];
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
  await expect(requireSession("/pt/docs")).rejects.toThrow("redirect:");
});

it("lets a signed-in user read", async () => {
  state.cookies = [{ name: "gf_session_dev", value: "ok" }];
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { status: "authenticated" } })));
  await expect(requireSession("/pt/docs")).resolves.toBeUndefined();
});
