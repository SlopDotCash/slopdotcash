// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { cyclePoolFunding } from "../src/kernels/poolFunding.ts";
const VAULT = "0x4F891b8c3d3fab9150fcdc94176b96863cd02899";
const funding = { period: 202612, facts: {}, display: "PointsOnly" } as never;
const cycle = (cycleId: string, over: Record<string, unknown> = {}) =>
  cyclePoolFunding({
    cycleId,
    fundingState: "committed",
    committedMinor: 100n,
    funding,
    deployments: [{ network: "base-mainnet", vault: VAULT }],
    vaults: [{ network: "base-mainnet", vault: VAULT.toLowerCase(), freeBalance: 777n }] as never,
    networkPays: () => true,
    ...over,
  } as never);
describe("cycle recorded padded", () => {
  it("still reads its own month's funding", () => {
    expect(cycle(" 2026-12 ")).toEqual({ funded: false, fundedMinor: 777n });
    expect(cycle("\t2026-12\n")).toEqual({ funded: false, fundedMinor: 777n });
    expect(cycle("2026-12")).toEqual({ funded: false, fundedMinor: 777n });
  });
  it("still reads another month, or no funding read, from the commitment", () => {
    expect(cycle(" 2026-11 ")).toEqual({ funded: true, fundedMinor: 100n });
    expect(cycle(" 2026-12 ", { funding: undefined })).toEqual({ funded: true, fundedMinor: 100n });
    expect(cycle(" 2026-12 ", { funding: undefined, fundingState: "pledged" })).toEqual({ funded: false, fundedMinor: 100n });
  });
});
