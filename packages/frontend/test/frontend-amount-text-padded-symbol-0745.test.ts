// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { amountText } from "../src/wallets/fee/feeCalls.ts";

describe("fee amount text recording spelling", () => {
  it("reads a padded symbol the same as an ordinary one", () => {
    expect(amountText({ amount: " 5 ", decimals: 0, symbol: " USDC " })).toBe("5 USDC");
    expect(amountText({ amount: "5", decimals: 0, symbol: "USDC" })).toBe("5 USDC");
  });

  it("still reads a different symbol differently", () => {
    expect(amountText({ amount: "5", decimals: 0, symbol: " SLOP " })).toBe("5 SLOP");
    expect(amountText({ amount: "5", decimals: 0, symbol: "SLOP" })).not.toBe(amountText({ amount: "5", decimals: 0, symbol: "USDC" }));
  });
});
