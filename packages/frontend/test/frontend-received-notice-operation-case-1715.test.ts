import { describe, expect, it } from "vitest";
import { receivedNotice } from "../src/wallets/owner/receivedNotice.ts";

describe("a received notice recorded in another spelling", () => {
  it("still reads a capitalised, padded deposit as received", () => {
    const notice = receivedNotice(" Deposit " as never, " Base ", " 0xabc ");
    expect(notice.startsWith("Deposit received in a Base block.")).toBe(true);
    expect(notice.endsWith("you can leave this page. 0xabc")).toBe(true);
  });
  it("still reads an ordinary withdrawal as sent", () => {
    expect(receivedNotice("withdraw", "Base", "0xabc").startsWith("Withdrawal sent in a Base block.")).toBe(true);
    expect(receivedNotice("deposit", "Base", "0xabc").startsWith("Deposit received")).toBe(true);
  });
});
