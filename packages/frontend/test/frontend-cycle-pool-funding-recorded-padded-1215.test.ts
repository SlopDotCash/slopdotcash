// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { cyclePoolFunding } from "../src/kernels/poolFunding.ts";
const cycleOf = (fundingState: string, committedMinor?: bigint) =>
  cyclePoolFunding({
    cycleId: "2026-12",
    fundingState,
    committedMinor,
    deployments: [],
  } as unknown as Parameters<typeof cyclePoolFunding>[0]);
describe("cycle funding recording spelling", () => {
  it("reads a padded committed cycle the same as an ordinary one", () => {
    expect(cycleOf(" Committed ", 125_000_000n)).toEqual({ funded: true, fundedMinor: 125_000_000n });
    expect(cycleOf("COMMITTED", 125_000_000n)).toEqual({ funded: true, fundedMinor: 125_000_000n });
    expect(cycleOf(" Pledged ", 125_000_000n)).toEqual({ funded: false, fundedMinor: 125_000_000n });
  });
  it("still reads an ordinary cycle as before", () => {
    expect(cycleOf("committed", 125_000_000n)).toEqual({ funded: true, fundedMinor: 125_000_000n });
    expect(cycleOf("pledged", 125_000_000n)).toEqual({ funded: false, fundedMinor: 125_000_000n });
    expect(cycleOf("committed", 0n)).toEqual({ funded: false, fundedMinor: 0n });
    expect(cycleOf("committed")).toEqual({ funded: false, fundedMinor: 0n });
  });
});
