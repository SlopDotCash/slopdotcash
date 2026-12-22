// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { depositedKey } from "../src/wallets/fee/feeCalls.ts";

describe("deposited key recording spelling", () => {
  it("keys a padded or capitalised item the same as an ordinary one", () => {
    expect(depositedKey(" 0XAB12 ")).toBe("slop:fee-deposit:v1:0xab12:deposited");
    expect(depositedKey("0xab12")).toBe("slop:fee-deposit:v1:0xab12:deposited");
  });

  it("still keys a different item differently", () => {
    expect(depositedKey(" 0xcd34 ")).toBe("slop:fee-deposit:v1:0xcd34:deposited");
    expect(depositedKey("0xcd34")).not.toBe(depositedKey("0xab12"));
  });
});
