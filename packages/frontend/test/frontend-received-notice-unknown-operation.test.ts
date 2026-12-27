import { describe, expect, it } from "vitest";
import { receivedNotice } from "../src/wallets/owner/receivedNotice.ts";

describe("receivedNotice", () => {
  it("an operation this build does not name is not reported as a withdrawal", () => {
    expect(receivedNotice("transfer" as never, "Base", "0xabc")).toContain("Transfer recorded in a Base block.");
  });
  it("named operations keep their wording", () => {
    expect(receivedNotice("deposit", "Base", "0xabc")).toContain("Deposit received in a Base block.");
    expect(receivedNotice("withdraw", "Base", "0xabc")).toContain("Withdrawal sent in a Base block.");
  });
});
