// spec/security/admission.md, "Evidence durability precedes a clean or malicious publication"
import { assert, describe, it } from "@effect/vitest";
import { inventoryBinds } from "../src/admission/binding.ts";

const sourceItem = { id: "src/index.ts", text: "export const one = 1;\n", sha256: "a".repeat(64) };
const executionItem = { id: "execution:run-1", text: "{}", sha256: "b".repeat(64) };

const source = {
  schemaVersion: "slop-scan-inventory-v2",
  items: [sourceItem],
  artifacts: [],
  visibilityGaps: ["advisory gap"],
};

describe("inventoryBinds visibility gaps", () => {
  it('binds a final inventory that keeps the source gaps and appends execution gaps (spec/security/admission.md, "Evidence durability precedes a clean or malicious publication")', () => {
    const final = {
      ...source,
      items: [sourceItem, executionItem],
      visibilityGaps: ["advisory gap", "execution gap"],
    };
    assert.strictEqual(inventoryBinds(source, final, { artifacts: [] }, [executionItem]), true);
    assert.strictEqual(inventoryBinds(source, source, { artifacts: [] }, []), true);
  });

  it("still refuses a final inventory that drops or rewrites a source gap", () => {
    const dropped = { ...source, items: [sourceItem, executionItem], visibilityGaps: [] };
    const rewritten = {
      ...source,
      items: [sourceItem, executionItem],
      visibilityGaps: ["other gap", "execution gap"],
    };
    assert.strictEqual(inventoryBinds(source, dropped, { artifacts: [] }, [executionItem]), false);
    assert.strictEqual(inventoryBinds(source, rewritten, { artifacts: [] }, [executionItem]), false);
  });
});
