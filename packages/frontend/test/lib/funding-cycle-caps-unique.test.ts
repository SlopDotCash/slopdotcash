import { expect, it } from "vitest";
import { fundingProjectOf } from "../../src/screens/funding/vault/project.schema.ts";

const projectRecordOf = (cycleCaps: unknown) => ({
  id: "slop",
  slug: "slop",
  reward: { kind: "monthly-pool", monthlyCapMinor: "250000000", cycleCaps },
});

it("reads funding cycle caps that name each cycle once", () => {
  for (const cycleCaps of [
    [],
    [{ cycleId: "2026-01", monthlyCapMinor: "999" }],
    [
      { cycleId: "2026-01", monthlyCapMinor: "999" },
      { cycleId: "2026-02", monthlyCapMinor: "888" },
    ],
  ]) {
    expect(fundingProjectOf(projectRecordOf(cycleCaps))).toBeDefined();
  }
  expect(fundingProjectOf({ id: "slop", slug: "slop", reward: { kind: "monthly-pool", monthlyCapMinor: "250000000" } })).toBeDefined();
});

it("refuses funding cycle caps that name one cycle twice, so no published cap is silently dead", () => {
  for (const cycleCaps of [
    [
      { cycleId: "2026-01", monthlyCapMinor: "999" },
      { cycleId: "2026-01", monthlyCapMinor: "111" },
    ],
    [
      { cycleId: "2026-02", monthlyCapMinor: "888" },
      { cycleId: "2026-01", monthlyCapMinor: "999" },
      { cycleId: "2026-02", monthlyCapMinor: "777" },
    ],
  ]) {
    expect(fundingProjectOf(projectRecordOf(cycleCaps))).toBeUndefined();
  }
});
