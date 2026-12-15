// spec/settlement/ownerTransactions.md, "Only the exact finalized submitted transaction completes the request"; spec/frontend/batchedDeposit.md, "Included or missing-event evidence leaves verification pending"; spec/frontend/provisionalVault.md, "Included deposits are received pending finality only when there is an exact deposit event"; spec/frontend/monthLock.md, "A failed transaction locks or releases nothing, an included lock waits for the finalized read before the card shows it, and an included release lowers the shown total at once"
import { describe, expect, it } from "vitest";
import { canonicalReceipt } from "../src/wallets/owner/evmEvidence.ts";
const lower = `0x${"ab".repeat(32)}`;
const upper = `0x${"AB".repeat(32)}`;
const receipt = { blockHash: lower, transactionHash: lower } as never;
describe("canonical receipt case", () => {
  it("a canonical hash in another case is still the receipt block", () => {
    expect(canonicalReceipt(receipt, upper, upper)).toBe(true);
  });
  it("another block still does not match", () => {
    expect(canonicalReceipt(receipt, lower, `0x${"cd".repeat(32)}`)).toBe(false);
    expect(canonicalReceipt(receipt, lower, undefined)).toBe(false);
  });
});
