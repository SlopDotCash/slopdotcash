// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { evidenceCategoryRank, evidenceWeight } from "../src/kernels/scoring/evidence.ts";

describe("evidence categories", () => {
  it("gives an unknown category no weight and the last rank", () => {
    const unknown = "unknown" as never;
    expect(evidenceWeight(unknown)).toBe(0);
    expect(evidenceCategoryRank(unknown)).toBe(5);
    expect(evidenceWeight("video")).toBe(2);
    expect(evidenceWeight("logs")).toBe(1);
    expect(evidenceCategoryRank("screenshot")).toBe(0);
  });
});
