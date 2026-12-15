// spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"
import { describe, expect, it } from "vitest";
import { bountyFeeBase, bountyResearcherBase } from "../src/kernels/fees.ts";

describe("bounty fee divisible", () => {
  it("takes no quarter of an indivisible gross", () => {
    expect(bountyFeeBase(6n)).toBe(0n);
    expect(bountyResearcherBase(6n)).toBe(0n);
    expect(bountyFeeBase(0n)).toBe(0n);
    expect(bountyFeeBase(-4n)).toBe(0n);
    expect(bountyResearcherBase(-4n)).toBe(0n);
  });
  it("still quarters a divisible gross", () => {
    expect(bountyFeeBase(100n)).toBe(25n);
    expect(bountyResearcherBase(100n)).toBe(75n);
  });
});
