// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { cyclePoolFunding, promisedOwed, zeroedPoolCap } from "../src/kernels/poolFunding.ts";

const cap = (assetKind: string) => ({ monthlyPool: true, monthlyCapMinor: 100n, hasCycleCaps: false, assetKind }) as never;
const funding = (display: string) => ({ display, facts: {} }) as never;

describe("pool funding recording spelling", () => {
  it("reads a padded funded pool the same as an ordinary one", () => {
    expect(zeroedPoolCap(cap(" Stablecoin "), funding(" PoolFunded "))).toBeUndefined();
    expect(zeroedPoolCap(cap("stablecoin"), funding("PoolFunded"))).toBeUndefined();
    expect(promisedOwed(funding(" PoolWithdrawn "))).toBeUndefined();
  });

  it("still zeroes the cap of a pool that is not funded, in its own asset word", () => {
    expect(zeroedPoolCap(cap(" Stablecoin "), funding(" PoolWithdrawn "))).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "$0" });
    expect(zeroedPoolCap(cap(" Token "), funding("points-only"))).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "0 TOKEN" });
  });

  it("reads a padded committed cycle as funded", () => {
    expect(cyclePoolFunding({ cycleId: "2026-12", fundingState: " Committed " as never, committedMinor: 5n, deployments: [] })).toEqual({ funded: true, fundedMinor: 5n });
    expect(cyclePoolFunding({ cycleId: "2026-12", fundingState: "pledged", committedMinor: 5n, deployments: [] })).toEqual({ funded: false, fundedMinor: 5n });
  });
});
