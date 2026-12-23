// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { zeroedPoolCap, type PoolCap, type PoolFunding } from "../src/kernels/poolFunding.ts";
const capOf = (display: string, assetKind: string | undefined, patch: Partial<PoolCap> = {}) =>
  zeroedPoolCap(
    { monthlyPool: true, monthlyCapMinor: 100n, hasCycleCaps: false, assetKind, ...patch } as unknown as PoolCap,
    { display } as unknown as PoolFunding,
  );
describe("pool cap recording spelling", () => {
  it("reads a padded pool the same as an ordinary one", () => {
    expect(capOf(" Pool Funded ", " Stablecoin ")).toBeUndefined();
    expect(capOf("POOL_FUNDED", "token")).toBeUndefined();
    expect(capOf(" Withdrawn ", " Stablecoin ")).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "$0" });
    expect(capOf("withdrawn", " Token ")).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "0 TOKEN" });
  });
  it("still reads an ordinary pool as before", () => {
    expect(capOf("PoolFunded", "stablecoin")).toBeUndefined();
    expect(capOf("Withdrawn", "stablecoin")).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "$0" });
    expect(capOf("Withdrawn", "native")).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "0 TOKEN" });
    expect(capOf("Withdrawn", "stablecoin", { monthlyPool: false })).toBeUndefined();
    expect(capOf("Withdrawn", "stablecoin", { monthlyCapMinor: 0n })).toBeUndefined();
  });
});
