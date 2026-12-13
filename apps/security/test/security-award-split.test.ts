// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { assert, describe, it } from "@effect/vitest";
import { limbsToMinor } from "../src/fixPools/types.ts";
import { awardSplit } from "../src/terms/asset.ts";

describe("awardSplit", () => {
  it('refuses non-decimal gross amounts instead of letting BigInt reinterpret or throw on them (spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset")', () => {
    assert.deepStrictEqual(
      ["0x10", " 16 ", "+16", "16.0", "", "sixteen"].map((grossMinor) => awardSplit(grossMinor, "StandardSplit").kind),
      ["indivisible", "indivisible", "indivisible", "indivisible", "indivisible", "indivisible"],
    );
    assert.deepStrictEqual(awardSplit("16", "StandardSplit"), {
      kind: "split",
      shares: { grossMinor: "16", researcherMinor: "12", slopMinor: "4" },
    });
  });

  it('gives a fee-on-top researcher the whole award and rounds the 15% fee charged on top up to a whole base unit (spec/settlement/money.md, "A security fee charged on top rounds up and leaves the whole award to the researcher")', () => {
    assert.deepStrictEqual(
      ["1", "20", "21", "1000000", "100000001"].map((grossMinor) => awardSplit(grossMinor, "FeeOnTop")),
      [
        { kind: "split", shares: { grossMinor: "1", researcherMinor: "1", slopMinor: "1" } },
        { kind: "split", shares: { grossMinor: "20", researcherMinor: "20", slopMinor: "3" } },
        { kind: "split", shares: { grossMinor: "21", researcherMinor: "21", slopMinor: "4" } },
        { kind: "split", shares: { grossMinor: "1000000", researcherMinor: "1000000", slopMinor: "150000" } },
        { kind: "split", shares: { grossMinor: "100000001", researcherMinor: "100000001", slopMinor: "15000001" } },
      ],
    );
    assert.strictEqual(awardSplit("0", "FeeOnTop").kind, "indivisible");
  });

  it('returns canonical shares for a leading-zero gross amount (spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset")', () => {
    assert.deepStrictEqual(awardSplit("000100", "StandardSplit"), {
      kind: "split",
      shares: { grossMinor: "100", researcherMinor: "75", slopMinor: "25" },
    });
    assert.deepStrictEqual(awardSplit("000100", "FeeOnTop"), {
      kind: "split",
      shares: { grossMinor: "100", researcherMinor: "100", slopMinor: "15" },
    });
  });
});

describe("limbsToMinor", () => {
  it('decodes only canonical base-1000 limbs, refusing negative, fractional or oversized ones as zero (spec/security/fixPools.md, "A new programme charges the 15% security fee on top while earlier 75/25 programmes keep their immutable terms")', () => {
    assert.strictEqual(limbsToMinor([-1]), "0");
    assert.strictEqual(limbsToMinor([1, -1]), "0");
    assert.strictEqual(limbsToMinor([1.5]), "0");
    assert.strictEqual(limbsToMinor([1000]), "0");
    assert.strictEqual(limbsToMinor([]), "0");
    assert.strictEqual(limbsToMinor([5, 1]), "1005");
    assert.strictEqual(limbsToMinor([999, 999]), "999999");
  });
});
