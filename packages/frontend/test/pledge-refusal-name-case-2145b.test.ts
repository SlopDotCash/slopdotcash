// spec/frontend/vaultLocks.md, "A vault with month locks refuses a withdrawal into its locked funds before the wallet is asked, and Slop's own guard applies only to a vault without them"; spec/frontend/monthLock.md, "A failed transaction locks or releases nothing, an included lock waits for the finalized read before the card shows it, and an included release lowers the shown total at once"; spec/settlement/escrow.md, "Only the owner withdraws unused free funds, to itself, less a 2% fee rounded up"
import { describe, expect, it } from "vitest";
import { contractError } from "../src/wallets/owner/pledgeRefusals.ts";

const refusal = { name: "PledgeTooLow", selector: "0x12345678" };

describe("contractError", () => {
  it("recognises the refusal name spelled in lowercase", () => {
    expect(contractError(new Error("execution reverted: pledgetoolow"), refusal)).toBe(true);
  });

  it("still recognises the exact name and leaves an unrelated error unmatched", () => {
    expect(contractError(new Error("PledgeTooLow"), refusal)).toBe(true);
    expect(contractError(new Error("insufficient funds"), refusal)).toBe(false);
  });
});
