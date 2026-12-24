import { afterEach, describe, expect, it, vi } from "vitest";
import { writeClipboard } from "../src/platform/navigatorClipboard.ts";

describe("copying when the browser offers no clipboard", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("rejects with a clear failure instead of a missing-object throw", async () => {
    vi.stubGlobal("navigator", {});
    await expect(writeClipboard("hello")).rejects.toThrow("Clipboard unavailable");
    vi.stubGlobal("navigator", { clipboard: {} });
    await expect(writeClipboard("hello")).rejects.toThrow("Clipboard unavailable");
  });
  it("still writes through an available clipboard", async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    await writeClipboard("hello");
    expect(writeText).toHaveBeenCalledWith("hello");
  });
});
