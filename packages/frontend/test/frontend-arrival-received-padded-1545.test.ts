// spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"
import { describe, expect, it } from "vitest";
import { sourceOf } from "../src/platform/arrivalSource.ts";
import { receivedNotice } from "../src/wallets/owner/receivedNotice.ts";

describe("arrival and received recording spelling", () => {
  it("reads a padded arrival source the same as an ordinary one", () => {
    expect(sourceOf(" Twitter ")).toBe("twitter");
    expect(sourceOf("twitter")).toBe("twitter");
    expect(sourceOf(" not a source! ")).toBeNull();
    expect(sourceOf(null)).toBeNull();
  });

  it("announces a padded deposit as a deposit received", () => {
    expect(receivedNotice(" Deposit " as never, " Base ", " 0xabc ")).toBe(receivedNotice("deposit", "Base", "0xabc"));
    expect(receivedNotice("deposit", "Base", "0xabc")).toContain("Deposit received");
    expect(receivedNotice(" Withdraw " as never, "Base", "0xabc")).toContain("Withdrawal sent");
  });
});
