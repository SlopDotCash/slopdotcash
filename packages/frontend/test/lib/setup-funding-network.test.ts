// spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately"
import { expect, it } from "vitest";
import { setupFundingOf } from "../../src/screens/setup/status/funding.schema.ts";

const monthlyOf = (network: unknown) => ({ mode: "monthly", network, symbol: "USDC", monthlyAmountMinor: "1500000000", decimals: 6 });
const bountyOf = (network: unknown) => ({ mode: "bounty", network, symbol: "USDC", awardAmountMinor: "2000000000", decimals: 6, state: "pledged" });

it("reads setup funding on a settlement chain", () => {
  for (const network of ["base", "ethereum", "robinhood", "solana"]) {
    expect(setupFundingOf(monthlyOf(network))).toBeDefined();
    expect(setupFundingOf(bountyOf(network))).toBeDefined();
  }
  expect(setupFundingOf(bountyOf(null))).toBeDefined();
});

it("refuses setup funding whose network names no settlement chain", () => {
  for (const network of ["Base", "BASE", " base", "base ", "", "bitcoin", "base-mainnet", "solana-mainnet", "mainnet"]) {
    expect(setupFundingOf(monthlyOf(network))).toBeUndefined();
    expect(setupFundingOf(bountyOf(network))).toBeUndefined();
  }
});
