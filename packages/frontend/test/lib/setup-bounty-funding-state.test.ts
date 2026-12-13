import { expect, it } from "vitest";
import { setupFundingOf } from "../../src/screens/setup/status/funding.schema.ts";

it('reads setup bounty funding in a producer state (spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately")', () => {
  expect(setupFundingOf({ mode: "bounty", network: "base", symbol: "USDC", awardAmountMinor: "2000000000", decimals: 6, state: "verified" })).toBeDefined();
});

it('refuses setup bounty funding in a state the producer never reports (spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately")', () => {
  expect(setupFundingOf({ mode: "bounty", network: "base", symbol: "USDC", awardAmountMinor: "2000000000", decimals: 6, state: "funded" })).toBeUndefined();
  expect(setupFundingOf({ mode: "bounty", network: "base", symbol: "USDC", awardAmountMinor: "2000000000", decimals: 6, state: "" })).toBeUndefined();
});
