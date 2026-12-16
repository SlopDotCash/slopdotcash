import { describe, expect, it } from "vitest";
import { getTarget, loadTarget, unregisterTarget } from "../index.ts";

describe("loadTarget", () => {
  it("unregistering a target while it loads does not bring it back", async () => {
    const loading = loadTarget("ts");
    unregisterTarget("ts");
    await expect(loading).resolves.toBeUndefined();
    expect(getTarget("ts")).toBeUndefined();
    const loaded = await loadTarget("ts");
    expect(loaded?.id).toBe("ts");
    unregisterTarget("ts");
  });
});
