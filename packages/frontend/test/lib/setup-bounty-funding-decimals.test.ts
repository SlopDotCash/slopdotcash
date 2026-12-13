import { expect, it } from "vitest";
import { setupFundingOf } from "../../src/screens/setup/status/funding.schema.ts";

it('reads setup bounty funding with asset decimals (spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately")', () => {
  expect(setupFundingOf({ mode: "bounty", network: "base", symbol: "USDC", awardAmountMinor: "2000000000", decimals: 6, state: "pledged" })).toBeDefined();
});

it('refuses setup bounty funding whose decimals pass the asset bound (spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately")', () => {
  expect(setupFundingOf({ mode: "bounty", network: "base", symbol: "USDC", awardAmountMinor: "2000000000", decimals: 37, state: "pledged" })).toBeUndefined();
  expect(setupFundingOf({ mode: "bounty", network: "base", symbol: "USDC", awardAmountMinor: "2000000000", decimals: 6.5, state: "pledged" })).toBeUndefined();
});
