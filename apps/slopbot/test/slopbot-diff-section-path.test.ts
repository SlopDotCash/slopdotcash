// spec/slopbot/valueEvidence.md, "Line counts come from the exact patch or from hash-verified file text, and must sum to the commit's totals"
import { describe, expect, it } from "vitest";
import { modifiedDiffSection } from "../src/value/proofs/negotiatedDiff.ts";

const diffOf = (path: string) =>
  `diff --git a/${path} b/${path}\nindex abc1234..def5678 100644\n--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n-old\n+new\n`;

describe("modified diff section", () => {
  it("refuses a path with a dot or empty segment", () => {
    expect(modifiedDiffSection(diffOf("../x.ts"), "../x.ts")).toBeUndefined();
    expect(modifiedDiffSection(diffOf("src/../x.ts"), "src/../x.ts")).toBeUndefined();
    expect(modifiedDiffSection(diffOf("./x.ts"), "./x.ts")).toBeUndefined();
    expect(modifiedDiffSection(diffOf("src//x.ts"), "src//x.ts")).toBeUndefined();
    expect(modifiedDiffSection(diffOf("src/x.ts"), "src/x.ts")?.mode).toBe("100644");
  });
});
