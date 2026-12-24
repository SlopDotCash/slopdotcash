import { describe, expect, it } from "vitest";
import { moneyReceived, penaltyLabels } from "../src/screens/profiles/profile.ts";

const vault = (network: string) => [{ network, assetAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", assetDecimals: 6, netBase: "1500000" }] as never;
const money = (network: string) => moneyReceived({ tier: "production", direct: [{ amountMicro: "500000" }], vault: vault(network) } as never);

describe("a profile payment recorded with underscores", () => {
  it("still counts toward money received", () => {
    expect(money("base_mainnet")).toBe(2000000n);
    expect(money("Base Mainnet")).toBe(2000000n);
    expect(money("base-mainnet")).toBe(2000000n);
    expect(money("nowhere_mainnet")).toBe(500000n);
  });
  it("still labels a missing-evidence penalty", () => {
    expect(penaltyLabels["missing-evidence"]).toBe("Missing PR evidence");
    expect(penaltyLabels.missing_evidence).toBe("Missing PR evidence");
  });
});
