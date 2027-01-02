// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { assert, describe, it } from "@effect/vitest";
import { awardSplit } from "../src/terms/asset.ts";

describe("awardSplit unknown split", () => {
  it("refuses a split it does not know instead of paying the standard 75/25 split", () => {
    assert.deepStrictEqual(awardSplit("100", "fullAward" as never), { kind: "indivisible", message: "unknown award split" });
    assert.strictEqual(awardSplit("100", "" as never).kind, "indivisible");
  });

  it("keeps the three known splits as before", () => {
    assert.deepStrictEqual(awardSplit("100", "StandardSplit"), {
      kind: "split",
      shares: { grossMinor: "100", researcherMinor: "75", slopMinor: "25" },
    });
    assert.deepStrictEqual(awardSplit("100", "FullAward"), {
      kind: "split",
      shares: { grossMinor: "100", researcherMinor: "100", slopMinor: "0" },
    });
    assert.strictEqual(awardSplit("100", "FeeOnTop").kind, "split");
  });
});
