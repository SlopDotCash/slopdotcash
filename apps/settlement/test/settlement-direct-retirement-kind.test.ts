// spec/settlement/directBounty.md, "Paid legs and prior intent generations remain permanent"
import { describe, expect, it } from "vitest";
import { retirementOf } from "../src/direct/journal.vibe";

const citation = 'spec/settlement/directBounty.md, "Paid legs and prior intent generations remain permanent"';

describe("stored direct payment retirement kind", () => {
  it(`a retirement kind named like a prototype member is unverified, not certified (${citation})`, () => {
    for (const kind of ["constructor", "toString", "hasOwnProperty", "__proto__", "unknown-kind"]) {
      const retirement = retirementOf({ kind }, 1);
      expect(retirement.kind).toBe("Unverified");
      expect(retirement.certified).toBe(false);
    }
  });

  it(`the three stored retirement kinds still certify (${citation})`, () => {
    expect(retirementOf({ kind: "evm-nonce-retired" }, 1)).toMatchObject({ kind: "EvmRetired", certified: true });
    expect(retirementOf({ kind: "consent-renewal" }, 1)).toMatchObject({ kind: "SameRequest", certified: true });
    expect(retirementOf({ kind: "solana-expired" }, 1)).toMatchObject({ kind: "SolanaRetired", certified: true, lane: "Both" });
  });
});
