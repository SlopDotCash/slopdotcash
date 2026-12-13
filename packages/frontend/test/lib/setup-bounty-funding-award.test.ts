import { expect, it } from "vitest";
import { setupFundingOf } from "../../src/screens/setup/status/funding.schema.ts";

it('reads setup bounty funding with a positive award (spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately")', () => {
  expect(setupFundingOf({ mode: "bounty", network: "base", symbol: "USDC", awardAmountMinor: "2000000000", decimals: 6, state: "pledged" })).toBeDefined();
});

it('refuses setup bounty funding without a positive award (spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately")', () => {
  expect(setupFundingOf({ mode: "bounty", network: "base", symbol: "USDC", awardAmountMinor: "0", decimals: 6, state: "pledged" })).toBeUndefined();
  expect(setupFundingOf({ mode: "bounty", network: "base", symbol: "USDC", awardAmountMinor: "0200", decimals: 6, state: "pledged" })).toBeUndefined();
});
