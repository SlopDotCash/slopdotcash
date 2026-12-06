// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { assert, describe, it } from "@effect/vitest";
import { awardSplit } from "../src/terms/asset.ts";

describe("awardSplit", () => {
  it('refuses non-decimal gross amounts instead of letting BigInt reinterpret or throw on them (spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset")', () => {
    assert.deepStrictEqual(
      ["0x10", " 16 ", "+16", "16.0", "", "sixteen"].map((grossMinor) => awardSplit(grossMinor, false).kind),
      ["indivisible", "indivisible", "indivisible", "indivisible", "indivisible", "indivisible"],
    );
    assert.deepStrictEqual(awardSplit("16", false), {
      kind: "split",
      shares: { grossMinor: "16", researcherMinor: "12", slopMinor: "4" },
    });
  });
});
