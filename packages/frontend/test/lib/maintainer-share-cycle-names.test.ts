import { expect, it } from "vitest";
import { publishedShare } from "../../src/projections/maintainerShare.ts";

const now = new Date("2026-12-17T00:00:00Z");
const project = (cycleId: string) => ({
  reward: {
    kind: "monthly-pool", monthlyCapMinor: "1000000", maintainerShare: 500,
    cycleCaps: [{ cycleId, monthlyCapMinor: "2000000" }],
  },
}) as never;
const bad = ["", " ", " named", "named "];

it("reads a maintainer share naming its cycle cap cycle", () => {
  expect(publishedShare(project("2026-12"), now).tag).not.toBe("NoShare");
});
it("refuses a maintainer share with an unnamed or padded cycle cap cycle", () => {
  for (const value of bad) {
    expect(publishedShare(project(value), now).tag).toBe("NoShare");
  }
});
