// spec/ui/copy.md, "Copying starts from ready and reports the browser's answer"
import { afterEach, describe, expect, it, vi } from "vitest";
import { writeClipboard } from "../src/platform/navigatorClipboard.ts";

describe("writeClipboard without a clipboard", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("rejects as unavailable instead of reading a missing navigator", async () => {
    vi.stubGlobal("navigator", undefined);
    await expect(writeClipboard("x")).rejects.toThrow("Clipboard is unavailable.");
  });
  it("rejects as unavailable when the browser exposes no clipboard", async () => {
    vi.stubGlobal("navigator", {});
    await expect(writeClipboard("x")).rejects.toThrow("Clipboard is unavailable.");
  });
});
