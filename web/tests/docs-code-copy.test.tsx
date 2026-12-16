// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocBlocks } from "@/components/docs/doc-blocks";
import { getDocsTree } from "@/lib/docs/registry";

afterEach(cleanup);

describe("docs code blocks", () => {
  it("copies a code example", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const tree = getDocsTree("en")!;
    const block = Object.values(tree.pages).flatMap((page) => page.blocks).find((item) => item.kind === "code")!;

    render(<DocBlocks blocks={[block]} copy={tree.chrome.copy} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Copy" })[0]);

    await waitFor(() => expect(writeText).toHaveBeenCalled());
    await screen.findByRole("button", { name: "Copied" });
  });
});
