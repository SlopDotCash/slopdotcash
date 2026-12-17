import { describe, expect, it } from "vitest";
import { withExecutionEvidence } from "../src/scanner/inspect/inspection.ts";
describe("execution evidence duplicate", () => {
  it("evidence naming an item already in the inventory is not added twice", () => {
    const inspection = {
      items: [{ id: "a", text: "first", sha256: "x" }],
      visibilityGaps: [],
      classifications: [],
      artifacts: [],
      media: [],
    } as never;
    const next = withExecutionEvidence(inspection, [{ id: "a", text: "again" }, { id: "b", text: "new" }, { id: "b", text: "twice" }], []);
    expect(next.items.map((item) => item.id)).toEqual(["a", "b"]);
  });
});
