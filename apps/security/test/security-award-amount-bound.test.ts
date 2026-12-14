// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { awardSplit, limbsOf } from "../src/terms/asset.ts";

describe("award amount bound", () => {
  it("splits an in-bound gross amount", () => {
    expect(awardSplit("100", "StandardSplit")).toEqual({ kind: "split", shares: { grossMinor: "100", researcherMinor: "75", slopMinor: "25" } });
    expect(limbsOf("1234567")).toEqual([567, 234, 1]);
  });

  it("splits an in-bound gross amount padded with leading zeros", () => {
    const padded = "0".repeat(50) + "100";
    expect(awardSplit(padded, "StandardSplit")).toEqual({ kind: "split", shares: { grossMinor: "100", researcherMinor: "75", slopMinor: "25" } });
    expect(limbsOf(padded)).toEqual([100]);
    expect(awardSplit("0".repeat(50) + (1n << 128n).toString(), "FullAward").kind).toBe("indivisible");
    expect(limbsOf("0".repeat(50) + (1n << 128n).toString())).toEqual([]);
  });

  it("refuses a gross amount past the bound other amount readers enforce", () => {
    const past = (1n << 128n).toString();
    expect(awardSplit(past, "FullAward").kind).toBe("indivisible");
    expect(awardSplit("9".repeat(50), "FeeOnTop").kind).toBe("indivisible");
    expect(limbsOf(past)).toEqual([]);
    expect(limbsOf("9".repeat(50))).toEqual([]);
  });
});
