// spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately"
import { expect, it } from "vitest";
import { setupFundingOf } from "../../src/screens/setup/status/funding.schema.ts";

const monthly = (network: unknown, symbol: unknown) => ({ mode: "monthly", network, symbol, monthlyAmountMinor: "1500000000", decimals: 6 });

it("reads monthly setup funding that names its network and symbol", () => {
  expect(setupFundingOf(monthly("base", "USDC"))).toBeDefined();
  expect(setupFundingOf({ mode: "none" })).toBeDefined();
});

it("refuses monthly setup funding with an unnamed or padded network or symbol", () => {
  for (const bad of ["", " ", " base", "base "]) {
    expect(setupFundingOf(monthly(bad, "USDC"))).toBeUndefined();
    expect(setupFundingOf(monthly("base", bad))).toBeUndefined();
  }
});
