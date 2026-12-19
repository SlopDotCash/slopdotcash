// spec/slopbot/valueEvidence.md, "Line counts come from the exact patch or from hash-verified file text, and must sum to the commit's totals"
import { describe, expect, it } from "vitest";
import { patchCounts } from "../src/value/proofs/patch.ts";

describe("patchCounts", () => {
  it("does not count the --- and +++ file headers of a full diff", () => {
    const diff = "diff --git a/x.ts b/x.ts\n--- a/x.ts\n+++ b/x.ts\n@@ -1 +1 @@\n-old\n+new\n";
    expect(patchCounts(diff)).toEqual({ additions: 1, deletions: 1 });
  });

  it("still counts hunk-only patches and header-looking content lines inside a hunk", () => {
    expect(patchCounts("@@ -1 +1 @@\n-old\n+new\n")).toEqual({ additions: 1, deletions: 1 });
    expect(patchCounts("@@ -1,2 +1,2 @@\n--- not a header\n+++ also content\n")).toEqual({ additions: 1, deletions: 1 });
  });

  it("resets the header state for each file in a multi-file diff", () => {
    const diff = "--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\ndiff --git a/y b/y\n--- a/y\n+++ b/y\n@@ -1 +1 @@\n-c\n+d\n";
    expect(patchCounts(diff)).toEqual({ additions: 2, deletions: 2 });
  });
});
