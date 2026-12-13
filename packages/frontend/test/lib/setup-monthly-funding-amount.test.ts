import { expect, it } from "vitest";
import { setupFundingOf } from "../../src/screens/setup/status/funding.schema.ts";

it('reads setup monthly funding with a positive amount (spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately")', () => {
  expect(setupFundingOf({ mode: "monthly", network: "base", symbol: "USDC", monthlyAmountMinor: "1500000000", decimals: 6 })).toBeDefined();
});

it('refuses setup monthly funding without a positive amount (spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately")', () => {
  expect(setupFundingOf({ mode: "monthly", network: "base", symbol: "USDC", monthlyAmountMinor: "0", decimals: 6 })).toBeUndefined();
  expect(setupFundingOf({ mode: "monthly", network: "base", symbol: "USDC", monthlyAmountMinor: "", decimals: 6 })).toBeUndefined();
  expect(setupFundingOf({ mode: "monthly", network: "base", symbol: "USDC", monthlyAmountMinor: "-100", decimals: 6 })).toBeUndefined();
});
