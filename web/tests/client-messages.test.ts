import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CLIENT_NAMESPACES, pickClientMessages } from "@/lib/client-messages";
import en from "@/messages/en.json";
import pt from "@/messages/pt.json";

const root = join(__dirname, "..");

/** Client components rendered on pages under app/[locale] (the API manual). */
function clientFiles(): string[] {
  return ["components/ui/toast.tsx", "components/ui/modal.tsx", "components/docs/sidebar.tsx"];
}

describe("client messages", () => {
  it("covers every namespace read by client components under app/[locale]", () => {
    const used = new Set<string>();
    for (const file of clientFiles()) {
      const source = readFileSync(join(root, file), "utf8");
      for (const match of source.matchAll(/useTranslations\(\s*"([^".]+)/g)) used.add(match[1]);
    }
    expect(used.size).toBeGreaterThan(0);
    for (const namespace of used) expect(CLIENT_NAMESPACES).toContain(namespace);
  });

  it("keeps the browser payload small and the namespaces present in both languages", () => {
    for (const messages of [en, pt]) {
      const picked = pickClientMessages(messages as Record<string, unknown>);
      expect(Object.keys(picked).sort()).toEqual([...CLIENT_NAMESPACES].sort());
      expect(JSON.stringify(picked).length).toBeLessThan(30_000);
    }
  });
});
