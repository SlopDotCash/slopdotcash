// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { isSafePath, isSafeSegment } from "../src/value/proofs/gitObject.ts";

describe("isSafePath .git segment", () => {
  it("does not enter the .git directory in any letter case", () => {
    expect(isSafePath(".git/config")).toBe(false);
    expect(isSafePath("a/.GIT/hooks/x")).toBe(false);
  });
  it("refuses a top-level .git entry as a segment too", () => {
    expect(isSafeSegment(".git")).toBe(false);
    expect(isSafeSegment(".GIT")).toBe(false);
    expect(isSafeSegment(".github")).toBe(true);
  });
  it("keeps ordinary and .github paths unchanged", () => {
    expect(isSafePath(".github/workflows/ci.yml")).toBe(true);
    expect(isSafePath("src/index.ts")).toBe(true);
    expect(isSafePath("a/../b")).toBe(false);
  });
});
