// spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"
import { describe, expect, it } from "vitest";
import { receivedNotice } from "../src/wallets/owner/receivedNotice.ts";

describe("received notice", () => {
  it("reads as before for a plain network and hash", () => {
    expect(receivedNotice("deposit", "Base", "0xabc")).toBe(
      "Deposit received in a Base block. It counts once Base finalizes that block, usually within 20 minutes; you can leave this page. 0xabc",
    );
  });

  it("trims a padded network and hash and drops a blank hash", () => {
    expect(receivedNotice("withdraw", " Base ", " 0xabc ")).toBe(
      "Withdrawal sent in a Base block. It counts once Base finalizes that block, usually within 20 minutes; you can leave this page. 0xabc",
    );
    expect(receivedNotice("deposit", " ", "")).toBe(
      "Deposit received in a block. It counts once that block finalizes, usually within 20 minutes; you can leave this page.",
    );
  });
});
