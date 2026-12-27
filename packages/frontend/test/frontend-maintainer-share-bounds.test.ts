import { describe, expect, it } from "vitest";
import { maintainerShareLines } from "../src/projections/maintainerShare.ts";

const project = (maintainerShare: number) =>
  ({ reward: { kind: "monthly-pool", monthlyCapMinor: "1000000", maintainerShare } }) as never;

describe("maintainer share text", () => {
  it("shows no percent for a share outside the basis-point range", () => {
    const now = new Date("2026-12-19T00:00:00.000Z");
    expect(maintainerShareLines(project(15_000), now)?.card).toContain("none");
    expect(maintainerShareLines(project(Number.POSITIVE_INFINITY), now)?.card).toContain("none");
    expect(maintainerShareLines(project(2_500), now)?.card).toContain("25%");
  });
});
