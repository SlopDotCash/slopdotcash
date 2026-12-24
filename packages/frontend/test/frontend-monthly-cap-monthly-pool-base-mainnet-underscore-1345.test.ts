import { describe, expect, it } from "vitest";
import { monthlyCapMessages, vaultMonthlyCap } from "../src/wallets/owner/commitmentCalls.ts";

const asset = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

describe("a monthly cap recorded with underscores", () => {
  it("still reads its cap on its network", () => {
    expect(vaultMonthlyCap(
      { kind: "monthly_pool", chain: "base", monthlyCapMinor: "100", asset: null },
      { network: "base_mainnet", asset },
      6,
    )).toEqual({ kind: "cap", cap: 100n });
    expect(vaultMonthlyCap(
      { kind: "monthly-pool", chain: "base", monthlyCapMinor: "100", asset: null },
      { network: "base-mainnet", asset },
      6,
    )).toEqual({ kind: "cap", cap: 100n });
  });
  it("still refuses another kind", () => {
    expect(vaultMonthlyCap(
      { kind: "bounty_only", chain: "base", monthlyCapMinor: "100", asset: null },
      { network: "base_mainnet", asset },
      6,
    )).toEqual({ kind: "refused", message: monthlyCapMessages.noAmount });
  });
});
