// spec/points/authorship.md, "Recipient line weights sum additions plus deletions over claimed commit paths"
import { describe, expect, it } from "vitest";
import { survivingCommitLines } from "../src/kernels/scoring/lines.ts";

describe("surviving commit lines", () => {
  it("counts no surviving lines from counts naming no whole lines", () => {
    expect(survivingCommitLines([{ additions: Number.POSITIVE_INFINITY, deletions: 0 }])).toBe(0);
    expect(survivingCommitLines([{ additions: 2.5, deletions: 0 }])).toBe(0);
    expect(survivingCommitLines([{ additions: 10, deletions: 0 }, { additions: 0, deletions: Number.POSITIVE_INFINITY }])).toBe(10);
    expect(survivingCommitLines([{ additions: 10, deletions: 0 }, { additions: 0, deletions: 4 }])).toBe(6);
  });
});
