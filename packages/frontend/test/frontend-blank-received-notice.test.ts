import { describe, expect, it } from "vitest";
import { receivedNotice } from "../src/wallets/owner/receivedNotice.ts";
describe("blank received notice", () => {
  it("a blank network and hash name no empty block or trailing hash", () => {
    expect(receivedNotice("deposit", "  ", "  ")).toBe(
      "Deposit received in a block. It counts once that block finalizes, usually within 20 minutes; you can leave this page.",
    );
    expect(receivedNotice("withdraw", "robinhood", "0xabc")).toBe(
      "Withdrawal sent in a robinhood block. It counts once robinhood finalizes that block, usually within 20 minutes; you can leave this page. 0xabc",
    );
  });
});
