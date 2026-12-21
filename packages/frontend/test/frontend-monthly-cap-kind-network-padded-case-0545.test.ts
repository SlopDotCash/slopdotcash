// spec/settlement/monthlySettings.md, "The default starts on, and each change appends the next sequence"
import { describe, expect, it } from "vitest";
import { monthlyCapMessages, vaultMonthlyCap } from "../src/wallets/owner/commitmentCalls.ts";

const asset = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

describe("monthly cap recording spelling", () => {
  it("reads a padded or differently-cased kind and network the same as ordinary ones", () => {
    expect(vaultMonthlyCap(
      { kind: " Monthly-Pool ", chain: " Base ", monthlyCapMinor: "100", asset: null },
      { network: " Base-Mainnet ", asset: ` ${asset.toUpperCase()} ` },
      6,
    )).toEqual({ kind: "cap", cap: 100n });
    expect(vaultMonthlyCap(
      { kind: "monthly-pool", chain: "base", monthlyCapMinor: "100", asset: null },
      { network: "base-mainnet", asset },
      6,
    )).toEqual({ kind: "cap", cap: 100n });
  });

  it("still refuses another kind or an unrecognized network", () => {
    expect(vaultMonthlyCap(
      { kind: "bounty", chain: "base", monthlyCapMinor: "100", asset: null },
      { network: "base-mainnet", asset },
      6,
    )).toEqual({ kind: "refused", message: monthlyCapMessages.noAmount });
    expect(vaultMonthlyCap(
      { kind: "monthly-pool", chain: "base", monthlyCapMinor: "100", asset: null },
      { network: "nowhere", asset },
      6,
    )).toEqual({ kind: "refused", message: monthlyCapMessages.asset });
  });
});
