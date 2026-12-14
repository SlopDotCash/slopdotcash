import { describe, expect, it } from "vitest";
import { getTarget, loadTarget, unregisterTarget } from "../index.ts";

describe("unregisterTarget", () => {
  it("cancels a builtin load still in flight, and a later load registers it again", async () => {
    const loading = loadTarget("kotlin");
    unregisterTarget("kotlin");
    await expect(loading).resolves.toBeUndefined();
    expect(getTarget("kotlin")).toBeUndefined();

    const backend = await loadTarget("kotlin");
    expect(backend?.id).toBe("kotlin");
    expect(getTarget("kotlin")).toBe(backend);
    unregisterTarget("kotlin");
  });
});
