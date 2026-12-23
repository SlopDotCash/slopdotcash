// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { zeroedPoolCap } from "../src/kernels/poolFunding.ts";
const pool = { monthlyPool: true, monthlyCapMinor: 250_000_000n, hasCycleCaps: false };
const pointsOnly = { display: "PointsOnly" } as never;
describe("unfunded pool asset kind recorded padded", () => {
  it("still shows zero in its own asset", () => {
    expect(zeroedPoolCap({ ...pool, assetKind: " Stablecoin " } as never, pointsOnly)).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "$0" });
    expect(zeroedPoolCap({ ...pool, assetKind: "TOKEN" } as never, pointsOnly)).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "0 TOKEN" });
    expect(zeroedPoolCap({ ...pool, assetKind: "\tNative\n" } as never, pointsOnly)).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "0 TOKEN" });
    expect(zeroedPoolCap({ ...pool, assetKind: "stablecoin" }, pointsOnly)).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "$0" });
    expect(zeroedPoolCap(pool, pointsOnly)).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "$0" });
  });
  it("still shows no zeroed cap when funded, non-monthly or already zero", () => {
    expect(zeroedPoolCap({ ...pool, assetKind: " Stablecoin " } as never, { display: "PoolFunded" } as never)).toBeUndefined();
    expect(zeroedPoolCap({ ...pool, monthlyPool: false, assetKind: " Stablecoin " } as never, pointsOnly)).toBeUndefined();
    expect(zeroedPoolCap({ ...pool, monthlyCapMinor: 0n, assetKind: " Stablecoin " } as never, pointsOnly)).toBeUndefined();
  });
});
