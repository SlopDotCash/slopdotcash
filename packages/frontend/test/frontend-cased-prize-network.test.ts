import { describe, expect, it } from "vitest";
import { prizeReviewed } from "../src/screens/prizes/gate.ts";
describe("cased prize network", () => {
  it("a cased prize network still names its reviewed program", () => {
    expect(prizeReviewed(" Solana-Mainnet ")).toBe(prizeReviewed("solana-mainnet"));
    expect(prizeReviewed("BASE-MAINNET")).toBe(prizeReviewed("base-mainnet"));
    expect(prizeReviewed("nowhere-mainnet")).toBe(false);
  });
});
