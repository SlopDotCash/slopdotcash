// spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately"
import { expect, it } from "vitest";
import { setupFundingOf } from "../../src/screens/setup/status/funding.schema.ts";

const funding = (symbol: unknown) => ({ mode: "bounty", network: "base", symbol, awardAmountMinor: "1000000", decimals: 6, state: "pledged" });

it("reads bounty setup funding naming its symbol", () => {
  expect(setupFundingOf(funding("USDC"))).toBeDefined();
});

it("refuses bounty setup funding with an unnamed or padded symbol", () => {
  for (const bad of ["", " ", " USDC", "USDC "]) {
    expect(setupFundingOf(funding(bad))).toBeUndefined();
  }
});
