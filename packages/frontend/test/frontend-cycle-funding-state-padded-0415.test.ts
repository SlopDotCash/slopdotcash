// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { cyclePoolFunding } from "../src/kernels/poolFunding.ts";
const cycle = (fundingState: string, committedMinor = 100n) =>
  cyclePoolFunding({ cycleId: "2026-12", fundingState, committedMinor, deployments: [] } as never);
describe("cycle funding state recorded padded", () => {
  it("still reads a committed cycle as funded on its commitment", () => {
    expect(cycle(" Committed ")).toEqual({ funded: true, fundedMinor: 100n });
    expect(cycle("\tCOMMITTED\n")).toEqual({ funded: true, fundedMinor: 100n });
    expect(cycle("committed")).toEqual({ funded: true, fundedMinor: 100n });
  });
  it("still reads a pledged cycle, or a commitment of nothing, as not funded", () => {
    expect(cycle(" Pledged ")).toEqual({ funded: false, fundedMinor: 100n });
    expect(cycle(" Committed ", 0n)).toEqual({ funded: false, fundedMinor: 0n });
    expect(cycle("pledged")).toEqual({ funded: false, fundedMinor: 100n });
  });
});
