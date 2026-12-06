// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import {
  publishedSolanaTerms,
  publishedSolanaWay,
  publishedTerms,
  type FeeTerms,
} from "../src/wallets/fee/feeCalls.ts";

const stableMinor = "2000000";
const termsWith = (solana: Partial<typeof publishedSolanaTerms>): FeeTerms => ({
  ...publishedTerms,
  solana: { ...publishedSolanaTerms, ...solana },
});

describe("published Solana fee terms accept only exact-length addresses", () => {
  it("offers the Solana way for the published terms (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    expect(publishedSolanaWay(publishedTerms, stableMinor)).not.toBeNull();
  });

  it("rejects a program id that decodes to 33 bytes (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    expect(publishedSolanaWay(termsWith({ programId: "1".repeat(33) }), stableMinor)).toBeNull();
  });

  it("rejects a token that decodes to more than 32 bytes (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    expect(publishedSolanaWay(termsWith({ token: "z".repeat(44) }), stableMinor)).toBeNull();
  });

  it("rejects a kept-to address that decodes to 33 bytes (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    expect(publishedSolanaWay(termsWith({ keptTo: "1".repeat(33) }), stableMinor)).toBeNull();
  });

  it("still offers the way for a 32-zero-byte program id, which is a valid address (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    expect(publishedSolanaWay(termsWith({ programId: "1".repeat(32) }), stableMinor)).not.toBeNull();
  });
});
