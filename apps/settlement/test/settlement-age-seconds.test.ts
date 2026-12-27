import { describe, expect, it } from "vitest";
import { ageSeconds } from "../src/referrals/claimsView.ts";

describe("age in seconds", () => {
  it("counts whole elapsed seconds only", () => {
    expect(ageSeconds(1_001n, 1_000n)).toBe(0n);
    expect(ageSeconds(2_999n, 1_000n)).toBe(1n);
    expect(ageSeconds(3_000n, 1_000n)).toBe(2n);
    expect(ageSeconds(1_000n, 2_000n)).toBe(0n);
  });
});
