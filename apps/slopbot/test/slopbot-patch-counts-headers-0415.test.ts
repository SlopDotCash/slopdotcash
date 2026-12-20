// spec/slopbot/valueEvidence.md, "Line counts come from the exact patch or from hash-verified file text, and must sum to the commit's totals"
import { describe, expect, it } from "vitest";
import { patchCounts } from "../src/value/proofs/patch.ts";

describe("patch counts with diff file headers", () => {
  it("does not count the headers", () => {
    expect(patchCounts("--- a/x\n+++ b/x\n@@ -1 +1 @@\n-old\n+new\n")).toEqual({ additions: 1, deletions: 1 });
  });

  it("still counts signed hunk content", () => {
    expect(patchCounts("@@ -1 +1 @@\n---- x\n++++ x\n")).toEqual({ additions: 1, deletions: 1 });
    expect(patchCounts("+new\n-old\n")).toEqual({ additions: 1, deletions: 1 });
  });
});
