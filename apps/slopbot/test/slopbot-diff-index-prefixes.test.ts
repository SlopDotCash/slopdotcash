// spec/slopbot/valueEvidence.md, "Line counts come from the exact patch or from hash-verified file text, and must sum to the commit's totals"
import { describe, expect, it } from "vitest";
import { modifiedDiffSection } from "../src/value/proofs/negotiatedDiff.ts";

const section = (before: string, after: string) =>
  [
    "diff --git a/src/a.ts b/src/a.ts",
    `index ${before}..${after} 100644`,
    "--- a/src/a.ts",
    "+++ b/src/a.ts",
    "@@ -1 +1 @@",
    "-old",
    "+new",
    "",
  ].join("\n");

describe("diff index prefixes", () => {
  it("refuses a modified section whose index names no change", () => {
    const hash = "a".repeat(40);
    expect(modifiedDiffSection(section(hash, hash), "src/a.ts")).toBeUndefined();
    expect(modifiedDiffSection(section("0000000", "1234567"), "src/a.ts")).toBeUndefined();
    expect(modifiedDiffSection(section("1234567", "0000000"), "src/a.ts")).toBeUndefined();
  });
  it("still reads a modified section naming two blobs", () => {
    expect(modifiedDiffSection(section("1234567", "89abcde"), "src/a.ts")?.mode).toBe("100644");
  });
});
