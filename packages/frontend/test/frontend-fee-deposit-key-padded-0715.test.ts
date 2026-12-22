// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { feeDepositKey } from "../src/wallets/fee/feeCalls.ts";

describe("fee deposit key recording spelling", () => {
  it("keys a padded or capitalised item the same as an ordinary one", () => {
    expect(feeDepositKey(" 0XAB12 ")).toBe("slop:fee-deposit:v1:0xab12");
    expect(feeDepositKey("0xab12")).toBe("slop:fee-deposit:v1:0xab12");
  });

  it("still keys a different item differently", () => {
    expect(feeDepositKey(" 0xcd34 ")).toBe("slop:fee-deposit:v1:0xcd34");
    expect(feeDepositKey("0xcd34")).not.toBe(feeDepositKey("0xab12"));
  });
});
