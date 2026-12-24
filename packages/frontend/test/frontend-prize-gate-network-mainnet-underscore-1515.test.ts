import { describe, expect, it } from "vitest";
import { prizeReviewed } from "../src/screens/prizes/gate.ts";

describe("a prize network recorded with underscores", () => {
  it("still reads as reviewed", () => {
    expect(prizeReviewed("base_mainnet")).toBe(true);
    expect(prizeReviewed("solana_mainnet")).toBe(true);
    expect(prizeReviewed("robinhood_mainnet")).toBe(true);
    expect(prizeReviewed("Base Mainnet")).toBe(true);
    expect(prizeReviewed("base-mainnet")).toBe(true);
    expect(prizeReviewed("solana-mainnet")).toBe(true);
  });
  it("still reads an unknown network as not reviewed", () => {
    expect(prizeReviewed("nowhere_mainnet")).toBe(false);
    expect(prizeReviewed("")).toBe(false);
  });
});
