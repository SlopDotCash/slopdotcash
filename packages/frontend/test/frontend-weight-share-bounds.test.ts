// spec/frontend/projections.md, "A month with no archived record ranks everyone but the owner accounts, and says when a share is not listed"
import { describe, expect, it } from "vitest";
import { weightShare } from "../src/screens/cycles/CycleAllocation.tsx";
const view = { leaders: [{ weight: 1n }, { weight: 3n }] } as never;
describe("weight share bounds", () => {
  it("a leader weight past the whole reads as the whole, never past it", () => {
    expect(weightShare(view, 8n)).toBe(1_000_000n);
    expect(weightShare(view, -1n)).toBe(0n);
  });
  it("ordinary weights keep their share", () => {
    expect(weightShare(view, 1n)).toBe(250_000n);
    expect(weightShare({ leaders: [{ weight: -5n }, { weight: 5n }] } as never, 5n)).toBe(1_000_000n);
    expect(weightShare({ leaders: [] } as never, 5n)).toBe(0n);
  });
});
