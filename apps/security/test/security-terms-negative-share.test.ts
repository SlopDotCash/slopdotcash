// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { feeOnTop, platformShare, researcherShare } from "../src/terms/kernel.ts";

describe("security terms shares", () => {
  it("gives no fee or share for a non-positive gross", () => {
    expect(feeOnTop(-100n)).toBe(0n);
    expect(feeOnTop(0n)).toBe(0n);
    expect(researcherShare(-100n, false)).toBe(0n);
    expect(platformShare(-100n, false)).toBe(0n);
    expect(researcherShare(-100n, true)).toBe(0n);
    expect(platformShare(-100n, true)).toBe(0n);
    expect(researcherShare(0n, true)).toBe(0n);
    expect(platformShare(0n, false)).toBe(0n);
    expect(researcherShare(100n, false)).toBe(75n);
    expect(platformShare(100n, false)).toBe(25n);
  });
});
