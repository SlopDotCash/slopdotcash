// spec/settlement/monthlySettings.md, "The default starts on, and each change appends the next sequence"
import { describe, expect, it } from "vitest";
import { vaultMonthlyCap } from "../src/wallets/owner/commitmentCalls.ts";

const reward = {
  kind: "monthly-pool",
  chain: "base",
  monthlyCapMinor: "100",
  cycleCaps: [{ cycleId: "2020-01", monthlyCapMinor: "500" }],
  asset: null,
};
const deployment = { network: "base-mainnet", asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" };

describe("vault monthly cap clock", () => {
  it("does not revive an expired pinned cap for a non-finite now", () => {
    expect(vaultMonthlyCap(reward, deployment, 6, Date.parse("2027-01-01T00:00:00Z"))).toEqual({ kind: "cap", cap: 100n });
    expect(vaultMonthlyCap(reward, deployment, 6, Number.NaN).kind).toBe("refused");
    expect(vaultMonthlyCap(reward, deployment, 6, Number.NEGATIVE_INFINITY).kind).toBe("refused");
    expect(vaultMonthlyCap(reward, deployment, 6, Number.POSITIVE_INFINITY).kind).toBe("refused");
  });
});
