// spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"
import { describe, expect, it } from "vitest";
import type { Address } from "@repo/platform/chain/solanaWire";
import type { U64 } from "../src/chain/solana/bytes.ts";
import { fundingInstructions } from "../src/owner/ownerInstructions.ts";

const terms = (gross: bigint) => ({
  program: "Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS" as Address,
  project: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin" as Address,
  owner: "4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T" as Address,
  asset: { kind: "Native" } as const,
  operation: "deposit" as const,
  wallet: "So11111111111111111111111111111111111111112" as Address,
  gross: gross as U64,
});

describe("Solana funding instructions", () => {
  it("refuses a plan moving zero units", () => {
    expect(() => fundingInstructions(terms(0n))).toThrow(RangeError);
    expect(fundingInstructions(terms(1n))).toHaveLength(1);
  });
});
