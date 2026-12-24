import { describe, expect, it } from "vitest";
import { projectRewardSummaries } from "../src/kernels/rewardSummary.ts";

const project = (kind: string) =>
  ({
    status: "active",
    listingTier: "featured",
    reward: { kind: "monthly-pool", monthlyCapMinor: 5_000_000n },
    rewardAsset: {
      kind,
      network: "base",
      address: "0x0000000000000000000000000000000000000001",
      symbol: "USDC",
      decimals: 6,
    },
  }) as never;

describe("a monthly pool asset kind written in capitals", () => {
  it("still shows its dollar cap", () => {
    expect(projectRewardSummaries(project("Stablecoin"))).toEqual([{ kind: "monthly-pool", amount: "$5" }]);
    expect(projectRewardSummaries(project("STABLECOIN"))).toEqual(projectRewardSummaries(project("stablecoin")));
    expect(projectRewardSummaries(project("stablecoin"))).toEqual([{ kind: "monthly-pool", amount: "$5" }]);
  });
});
