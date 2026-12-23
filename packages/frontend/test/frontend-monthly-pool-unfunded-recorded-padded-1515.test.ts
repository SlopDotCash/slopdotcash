// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { monthlyPoolUnfunded } from "../src/kernels/assetText.ts";
const unfundedOf = (fundingState: string, committedMinor: bigint) =>
  monthlyPoolUnfunded({ fundingState, committedMinor } as unknown as Parameters<typeof monthlyPoolUnfunded>[0]);
describe("monthly pool unfunded recording spelling", () => {
  it("reads a padded pool the same as an ordinary one", () => {
    expect(unfundedOf(" Committed ", 100n)).toBe(false);
    expect(unfundedOf("COMMITTED", -100n)).toBe(true);
    expect(unfundedOf(" Pledged ", 100n)).toBe(true);
  });
  it("still reads an ordinary pool as before", () => {
    expect(unfundedOf("committed", 100n)).toBe(false);
    expect(unfundedOf("committed", 0n)).toBe(true);
    expect(unfundedOf("pledged", 100n)).toBe(true);
  });
});
