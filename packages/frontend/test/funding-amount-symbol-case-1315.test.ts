import { describe, expect, it } from "vitest";
import { fundingAmount } from "../src/screens/setup/status/checks.ts";

describe("fundingAmount", () => {
  it("gives a lower-case native symbol no dollar prefix", () => {
    expect(fundingAmount("1000000", 6, "eth", "base")).not.toContain("$");
    expect(fundingAmount("1000000", 6, "usdc", "base")).not.toContain("$");
  });
  it("still prefixes a project token", () => {
    expect(fundingAmount("1000000", 6, "SLOP", "base")).toContain("$");
  });
});
