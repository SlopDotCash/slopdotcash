import { expect, it } from "vitest";
import { publishedShare } from "../../src/projections/maintainerShare.ts";

const now = new Date("2026-12-17T00:00:00Z");
const project = (maintainerShare: number) => ({
  reward: { kind: "monthly-pool", monthlyCapMinor: "1000000", maintainerShare },
}) as never;

it("reads a maintainer share within the whole", () => {
  expect(publishedShare(project(500), now).tag).not.toBe("NoShare");
  expect(publishedShare(project(10000), now).tag).not.toBe("NoShare");
});
it("refuses a maintainer share beyond the whole", () => {
  expect(publishedShare(project(20000), now).tag).toBe("NoShare");
  expect(publishedShare(project(-100), now).tag).toBe("NoShare");
});
