// spec/frontend/vaultLocks.md, "A vault with month locks refuses a withdrawal into its locked funds before the wallet is asked, and Slop's own guard applies only to a vault without them"
import { describe, expect, it } from "vitest";
import { contractError, lockRefusal } from "../src/wallets/owner/pledgeRefusals.ts";

describe("pledge error name recording spelling", () => {
  it("reads an error named in another case the same as an ordinary one", () => {
    expect(lockRefusal("pledgetoolow")).toBe("A month in this range is already locked at a higher amount. A lock can be raised, never lowered.");
    expect(lockRefusal("PledgeTooLow")).toBe("A month in this range is already locked at a higher amount. A lock can be raised, never lowered.");
    expect(contractError({ message: "INSUFFICIENTFREEBALANCE" }, { name: "InsufficientFreeBalance", selector: "0x00000000" })).toBe(true);
  });

  it("still reads an unrelated or blank error as no refusal", () => {
    expect(lockRefusal("something else entirely")).toBeUndefined();
    expect(contractError("anything", { name: "   ", selector: "" })).toBe(false);
  });
});
