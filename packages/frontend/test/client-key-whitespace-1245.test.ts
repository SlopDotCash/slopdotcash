import { describe, expect, it } from "vitest";
import { clientKey } from "../src/projections/modelIdentity.ts";

describe("clientKey", () => {
  it("folds repeated internal spaces to one", () => {
    expect(clientKey("Muse  Code")).toBe("Muse");
    expect(clientKey("  Muse\tCode  ")).toBe("Muse");
  });

  it("still refuses an empty client name", () => {
    expect(clientKey("   ")).toBeNull();
    expect(clientKey(null)).toBeNull();
    expect(clientKey(undefined)).toBeNull();
  });
});
