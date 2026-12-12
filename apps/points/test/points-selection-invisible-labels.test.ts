// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, test } from "vitest";
import { hasBlockedLabel, hasClaimLabel, hasClaimLine, hasSecurityLabel, normalizeLabel } from "../src/kernels/scoring/selection.ts";

const citation = 'spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"';

describe(`census label reading (${citation})`, () => {
  test("invisible characters do not hide a blocked, security or claim label", () => {
    expect(hasBlockedLabel(["\u200bblocked"])).toBe(true);
    expect(hasBlockedLabel(["blocked\u200b"])).toBe(true);
    expect(hasSecurityLabel(["\u200bsecurity"])).toBe(true);
    expect(hasClaimLabel(["\u200bclaimed"], false)).toBe(true);
    expect(normalizeLabel(" \u200bBlocked\u200b ")).toBe("blocked");
  });

  test("an invisible claim slug is not a claim line", () => {
    expect(hasClaimLine("claiming: \u200b", false)).toBe(false);
    expect(hasClaimLine("claiming: fix-the-thing", false)).toBe(true);
  });

  test("ordinary labels still read as before", () => {
    expect(hasBlockedLabel(["blocked"])).toBe(true);
    expect(hasBlockedLabel(["enhancement"])).toBe(false);
    expect(hasSecurityLabel(["security"])).toBe(true);
  });
});
