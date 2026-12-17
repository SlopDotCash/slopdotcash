import { describe, expect, it, vi } from "vitest";
import { writeClipboard } from "../src/platform/navigatorClipboard.ts";
describe("clipboard unavailable", () => {
  it("a missing clipboard is reported as unavailable", async () => {
    vi.stubGlobal("navigator", {});
    await expect(writeClipboard("x")).rejects.toThrow("Clipboard is unavailable.");
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    await writeClipboard("x");
    expect(writeText).toHaveBeenCalledWith("x");
    vi.unstubAllGlobals();
  });
});
