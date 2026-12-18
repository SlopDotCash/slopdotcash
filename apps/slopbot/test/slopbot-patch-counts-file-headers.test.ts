import { describe, expect, it } from "vitest";
import { patchCounts } from "../src/value/proofs/patch.ts";

describe("patchCounts file headers", () => {
  it("counts hunk lines, not the --- and +++ file headers", () => {
    const diff = [
      "diff --git a/a.ts b/a.ts",
      "--- a/a.ts",
      "+++ b/a.ts",
      "@@ -1,2 +1,2 @@",
      "-old",
      "+++not-a-header",
      "diff --git a/b.ts b/b.ts",
      "--- a/b.ts",
      "+++ b/b.ts",
      "@@ -1 +1 @@",
      "-x",
      "+y",
      "",
    ].join("\n");
    expect(patchCounts(diff)).toEqual({ additions: 2, deletions: 2 });
    expect(patchCounts("+a\n-b\n")).toEqual({ additions: 1, deletions: 1 });
    expect(patchCounts("--- a/a.ts\n+++ b/a.ts\n")).toEqual({ additions: 0, deletions: 0 });
  });
});
