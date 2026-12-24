import { describe, expect, it } from "vitest";
import { inventoryBinds } from "../src/admission/binding.ts";

describe("inventoryBinds", () => {
  it("binds inventories whose item objects differ only in key order", () => {
    const source = { schemaVersion: "slop-scan-inventory-v2", items: [], artifacts: [], visibilityGaps: [] };
    const final = {
      schemaVersion: "slop-scan-inventory-v2",
      items: [{ sha256: "abc", text: "t", id: "execution:1" }],
      artifacts: [],
      visibilityGaps: [],
    };
    expect(inventoryBinds(source, final, { artifacts: [] }, [{ id: "execution:1", text: "t", sha256: "abc" }])).toBe(true);
  });

  it("still refuses an item whose values differ", () => {
    const source = { schemaVersion: "slop-scan-inventory-v2", items: [], artifacts: [], visibilityGaps: [] };
    const final = {
      schemaVersion: "slop-scan-inventory-v2",
      items: [{ sha256: "def", text: "t", id: "execution:1" }],
      artifacts: [],
      visibilityGaps: [],
    };
    expect(inventoryBinds(source, final, { artifacts: [] }, [{ id: "execution:1", text: "t", sha256: "abc" }])).toBe(false);
  });
});
