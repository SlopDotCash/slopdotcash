// spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates"
import { describe, expect, it } from "vitest";
import { indexValid } from "../src/screens/projects/summary.ts";

const index = (generatedAt: string, rowGeneratedAt = generatedAt) =>
  indexValid({
    generatedAt,
    cycles: [{
      projectId: "project-1",
      cycleId: "2026-12",
      generatedAt: rowGeneratedAt,
      reward: { approvedMinor: "0", feeMinor: "0", paidMinor: "0" },
    }],
  } as unknown as Parameters<typeof indexValid>[0]);

describe("cycle index generated day", () => {
  it("accepts an index generated on a day that exists, leap day included", () => {
    expect(index("2026-12-10T00:00:00.000Z")).toBe(true);
    expect(index("2024-02-29T00:00:00.000Z")).toBe(true);
  });

  it("refuses an index or row generated on a day that does not exist", () => {
    for (const generatedAt of ["2026-02-30T00:00:00.000Z", "2026-04-31T00:00:00.000Z", "2026-02-29T00:00:00.000Z"]) {
      expect(index(generatedAt)).toBe(false);
      expect(index("2026-12-10T00:00:00.000Z", generatedAt)).toBe(false);
    }
  });
});
