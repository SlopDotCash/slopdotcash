// spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately"
import { describe, expect, it } from "vitest";
import { setupFundingOf } from "../src/screens/setup/status/funding.schema.ts";

describe("setup funding record", () => {
  it("reads funding with unusable decimals or amount as unavailable", () => {
    const monthly = { mode: "monthly", network: "base", symbol: "USDC", monthlyAmountMinor: "1500000000", decimals: 6 };
    expect(setupFundingOf(monthly)).toEqual(monthly);
    expect(setupFundingOf({ ...monthly, decimals: 1.5 })).toBeUndefined();
    expect(setupFundingOf({ ...monthly, decimals: -1 })).toBeUndefined();
    expect(setupFundingOf({ ...monthly, monthlyAmountMinor: "-5" })).toBeUndefined();
    expect(setupFundingOf({ mode: "bounty", network: "base", symbol: "USDC", awardAmountMinor: "1.5", decimals: 6, state: "pledged" })).toBeUndefined();
  });
});
