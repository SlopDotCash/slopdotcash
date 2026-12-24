import { describe, expect, it } from "vitest";
import { zeroedPoolCap } from "../src/kernels/poolFunding.ts";

const cap = (assetKind: string) =>
  ({ monthlyPool: true, monthlyCapMinor: 100n, hasCycleCaps: false, assetKind: assetKind as never });
const funding = (display: string) => ({ display }) as never;

describe("an unfunded pool asset kind in capitals", () => {
  it("still zeroes its cap in its own asset", () => {
    expect(zeroedPoolCap(cap("Stablecoin"), funding("PoolUnfunded"))?.monthlyCapDisplay).toBe("$0");
    expect(zeroedPoolCap(cap("stablecoin"), funding("PoolUnfunded"))?.monthlyCapDisplay).toBe("$0");
    expect(zeroedPoolCap(cap("TOKEN"), funding("PoolUnfunded"))?.monthlyCapDisplay).toBe("0 TOKEN");
    expect(zeroedPoolCap(cap("Stablecoin"), funding("pool-funded"))).toBeUndefined();
    expect(zeroedPoolCap(cap("stablecoin"), funding("PoolFunded"))).toBeUndefined();
  });
});
