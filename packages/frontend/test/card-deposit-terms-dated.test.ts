// spec/frontend/feePages.md, "The card gate's deposit is exactly US$5 in a chain's stablecoin, or the SLOP its ask fixed, kept to the address its ask fixed"
import { describe, expect, it } from "vitest";
import { flatFeeSwitchedOn } from "@repo/backend/client";
import { type CardLedger, cardLedgerPublished, cardLedgers } from "../gen/fees__cardDeposits.ts";
import { depositTerms } from "../src/screens/cards/deposits.ts";
import { maintainerTerms } from "../src/screens/cards/terms.ts";

const beforeDeposits = { maintainer: "2026-12-25", deposit: "2026-12-24" } as const;

const dated = (ledgers: ReadonlyArray<CardLedger>, maintainer: string, deposit: string) =>
  !ledgers.some(cardLedgerPublished) || (maintainer > beforeDeposits.maintainer && deposit > beforeDeposits.deposit && maintainer >= deposit);

const beforeSlop = "2026-12-28";

describe("Terms are dated anew before a deposit contract is published", () => {
  it("raise both terms versions in the change that publishes one", () => {
    expect(dated(cardLedgers, maintainerTerms.version, depositTerms.version)).toBe(true);
    const published = cardLedgers.map((ledger, index) => (index === 0 ? { ...ledger, contract: `0x${"1".repeat(40)}`, startBlock: 1 } : ledger));
    expect([
      dated(published, "2026-12-25", "2026-12-24"),
      dated(published, "2026-12-25", "2027-01-05"),
      dated(published, "2027-01-05", "2026-12-24"),
      dated(published, "2027-01-04", "2027-01-05"),
      dated(published, "2027-01-05", "2027-01-05"),
      dated(cardLedgers.map((ledger) => ({ ...ledger, contract: "", startBlock: 0 })), "2026-12-25", "2026-12-24"),
    ]).toEqual([false, false, false, false, true, true]);
  });

  it("raise the deposit terms version in the change that switches the fixed fee on, because it brings SLOP", () => {
    expect(!flatFeeSwitchedOn || depositTerms.version > beforeSlop).toBe(true);
  });
});
