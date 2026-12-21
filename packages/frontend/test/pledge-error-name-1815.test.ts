// spec/frontend/vaultLocks.md, "A vault with month locks refuses a withdrawal into its locked funds before the wallet is asked, and Slop's own guard applies only to a vault without them"
import { describe, expect, it } from "vitest";
import { lockRefusal } from "../src/wallets/owner/pledgeRefusals.ts";

describe("pledge refusal", () => {
  it("explains a refusal carried only in the error name", () => {
    const caught = new Error("execution reverted");
    caught.name = "PledgeTooLow";
    expect(lockRefusal(caught)).toContain("already locked at a higher amount");
  });
  it("still explains a refusal named in the message and ignores others", () => {
    expect(lockRefusal(new Error("MonthlyAlreadyCommitted"))).toContain("already reserved for payout");
    expect(lockRefusal(new Error("user rejected"))).toBeUndefined();
  });
});
