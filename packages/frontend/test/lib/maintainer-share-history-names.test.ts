import { expect, it } from "vitest";
import { publishedShare } from "../../src/projections/maintainerShare.ts";

const now = new Date("2026-12-17T00:00:00Z");
const project = (throughCycle: string) => ({
  reward: {
    kind: "monthly-pool", monthlyCapMinor: "1000000", maintainerShare: 500,
    maintainerShareHistory: [{ throughCycle, basisPoints: 300 }],
  },
}) as never;
const bad = ["", " ", " named", "named "];

it("reads a maintainer share naming the cycle its history runs through", () => {
  expect(publishedShare(project("2026-11"), now).tag).not.toBe("NoShare");
});
it("refuses a maintainer share with an unnamed or padded history cycle", () => {
  for (const value of bad) {
    expect(publishedShare(project(value), now).tag).toBe("NoShare");
  }
});
