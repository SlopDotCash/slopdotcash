// spec/fees/cardDeposits.md, "The split ledgers are published constants, and a ledger with no contract does nothing"
import { describe, expect, it } from "vitest";
import { cardLedgerOf, keptLedgersOf } from "../src/submissionFee/cardTerms.ts";

const ledgers = [
  { ledger: "base-card", chain: "base" },
  { ledger: "solana-card", chain: "solana" },
] as never;

describe("card ledger network reading", () => {
  it("finds a ledger whose network is written in capitals or padded", () => {
    expect(cardLedgerOf(" BASE-CARD ", ledgers)).toEqual({ ledger: "base-card", chain: "base" });
    expect(cardLedgerOf(" bogus ", ledgers)).toBeUndefined();
    expect(keptLedgersOf(" Base ", ledgers)).toEqual(["base", "base-card"]);
    expect(keptLedgersOf("solana", ledgers)).toEqual(["solana", "solana-card"]);
  });
});
