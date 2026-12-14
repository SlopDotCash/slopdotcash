// spec/security/fixPools.md, "A new programme charges the 15% security fee on top while earlier 75/25 programmes keep their immutable terms"
import { describe, expect, it } from "vitest";
import { limbsToMinor, validGithubId } from "../src/fixPools/types.ts";

describe("fix-pool id and limbs", () => {
  it("refuses an id or limb past its bound", () => {
    expect(validGithubId("9".repeat(100))).toBe(false);
    expect(validGithubId("9".repeat(21))).toBe(false);
    expect(validGithubId("123456789")).toBe(true);
    expect(limbsToMinor([1.5])).toBe("0");
    expect(limbsToMinor([-1])).toBe("0");
    expect(limbsToMinor([1000])).toBe("0");
    expect(limbsToMinor([5, 1])).toBe("1005");
    expect(limbsToMinor([])).toBe("0");
  });
});
