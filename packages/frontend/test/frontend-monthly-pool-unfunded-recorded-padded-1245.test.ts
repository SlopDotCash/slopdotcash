// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { monthlyPoolUnfunded } from "../src/kernels/assetText.ts";
const unfundedOf = (fundingState: string, committedMinor: bigint) =>
  monthlyPoolUnfunded({ fundingState, committedMinor } as unknown as Parameters<typeof monthlyPoolUnfunded>[0]);
describe("monthly pool funding recording spelling", () => {
  it("reads a padded committed pool the same as an ordinary one", () => {
    expect(unfundedOf(" Committed ", 125_000_000n)).toBe(false);
    expect(unfundedOf("COMMITTED", 125_000_000n)).toBe(false);
    expect(unfundedOf(" Pledged ", 125_000_000n)).toBe(true);
  });
  it("still reads an ordinary pool as before", () => {
    expect(unfundedOf("committed", 125_000_000n)).toBe(false);
    expect(unfundedOf("pledged", 125_000_000n)).toBe(true);
    expect(unfundedOf("committed", 0n)).toBe(true);
    expect(unfundedOf(" Committed ", 0n)).toBe(true);
  });
});
