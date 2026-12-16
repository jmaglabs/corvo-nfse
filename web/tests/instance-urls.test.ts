import { describe, expect, it } from "vitest";
import { withInstanceUrls } from "@/lib/docs/instance-urls";
import { DOC_SLUGS, getDocsTree } from "@/lib/docs/registry";

describe("manual addresses", () => {
  it.each(["pt", "en"])("shows only this installation's addresses (%s)", (locale) => {
    const tree = getDocsTree(locale)!;
    const all = [tree.home.blocks, ...DOC_SLUGS.map((slug) => tree.pages[slug].blocks)];
    const shown = JSON.stringify(withInstanceUrls(all, "https://api.minhaempresa.com.br", "https://nfs.minhaempresa.com.br"));
    expect(shown).not.toContain("api.corvo.tech");
    expect(shown).not.toContain("www.corvo.tech");
    expect(shown).toContain("https://api.minhaempresa.com.br/v1");
    expect(shown).toContain("https://nfs.minhaempresa.com.br/login?mode=signup");
  });
});
