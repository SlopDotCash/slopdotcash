// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { zeroedPoolCap } from "../src/kernels/poolFunding.ts";
const capOf = (assetKind: string | undefined, display: string, monthlyPool = true, monthlyCapMinor = 250_000_000n, hasCycleCaps = false) =>
  zeroedPoolCap(
    { monthlyPool, monthlyCapMinor, hasCycleCaps, assetKind } as unknown as Parameters<typeof zeroedPoolCap>[0],
    { display } as unknown as Parameters<typeof zeroedPoolCap>[1],
  );
describe("zeroed pool cap recording spelling", () => {
  it("shows zero in its own asset for a padded pool the same as an ordinary one", () => {
    expect(capOf(" Stablecoin ", "PoolUnfunded")).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "$0" });
    expect(capOf("Stable Coin", " PoolWithdrawn ")).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "$0" });
    expect(capOf(" Token ", "PoolUnfunded")).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "0 TOKEN" });
    expect(capOf("NATIVE", "PoolUnfunded")).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "0 TOKEN" });
    expect(capOf("stablecoin", " PoolFunded ")).toBeUndefined();
  });
  it("still shows zero for an ordinary pool as before", () => {
    expect(capOf("stablecoin", "PoolUnfunded")).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "$0" });
    expect(capOf("token", "PoolUnfunded")).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "0 TOKEN" });
    expect(capOf(undefined, "PoolUnfunded")).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "$0" });
    expect(capOf("stablecoin", "PoolFunded")).toBeUndefined();
    expect(capOf("stablecoin", "PoolUnfunded", false)).toBeUndefined();
    expect(capOf("stablecoin", "PoolUnfunded", true, 0n)).toBeUndefined();
    expect(capOf("stablecoin", "PoolUnfunded", true, 0n, true)).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "$0" });
  });
});
