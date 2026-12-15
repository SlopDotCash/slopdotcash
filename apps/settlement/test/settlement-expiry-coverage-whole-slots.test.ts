// spec/fees/conversion.md, "An unknown send is rebroadcast unchanged; only proven expiry retires it"
import { describe, expect, it } from "vitest";
import { matchingExpiryCoverage, type RetainedExpiryCoverage } from "../src/kernels/expiryCoverage.ts";

const coverage = (patch: Record<string, unknown>): RetainedExpiryCoverage =>
  ({
    kind: "present",
    history: {
      complete: true,
      blocks: 32,
      txId: "tx",
      blockhash: "hash",
      blockhashSlot: 100,
      tipSlot: 131,
      tipHash: "tip",
      digest: "digest",
      ...patch,
    },
  }) as RetainedExpiryCoverage;

describe("expiry coverage bounds", () => {
  it("does not match coverage naming impossible slots or no identity", () => {
    expect(matchingExpiryCoverage(coverage({ blockhashSlot: 100.5 }), coverage({ blockhashSlot: 100.5 }))).toBe(false);
    expect(matchingExpiryCoverage(coverage({ blockhashSlot: -1 }), coverage({ blockhashSlot: -1 }))).toBe(false);
    expect(matchingExpiryCoverage(coverage({ tipSlot: 99 }), coverage({ tipSlot: 99 }))).toBe(false);
    expect(matchingExpiryCoverage(coverage({ txId: "" }), coverage({ txId: "" }))).toBe(false);
    expect(matchingExpiryCoverage(coverage({ digest: "" }), coverage({ digest: "" }))).toBe(false);
  });
  it("still matches identical complete coverage", () => {
    expect(matchingExpiryCoverage(coverage({}), coverage({}))).toBe(true);
  });
});
