// spec/frontend/vaultLocks.md, "A vault with month locks refuses a withdrawal into its locked funds before the wallet is asked, and Slop's own guard applies only to a vault without them"
import { describe, expect, it } from "vitest";
import { contractError } from "../src/wallets/owner/pledgeRefusals.ts";

describe("pledge contract error", () => {
  it("does not match on a blank selector or name", () => {
    expect(contractError(new Error("anything"), { name: "", selector: "" })).toBe(false);
    expect(contractError(new Error("PledgeTooLow"), { name: "PledgeTooLow", selector: "0x1234" })).toBe(true);
    expect(contractError(new Error("other"), { name: "PledgeTooLow", selector: "0x1234" })).toBe(false);
  });
});
