import { expect, it } from "vitest";
import { fundingProjectOf } from "../../src/screens/funding/vault/project.schema.ts";

const projectRecordOf = (cycleId: unknown) => ({
  id: "slop",
  slug: "slop",
  reward: { kind: "monthly-pool", monthlyCapMinor: "250000000", cycleCaps: [{ cycleId, monthlyCapMinor: "999000000" }] },
  escrow: { chain: "base", deployments: [] },
});

it('reads a funding cycle cap whose cycleId names a real cycle month (spec/frontend/projections.md, "Award, funding and settlement status are independent facts")', () => {
  expect(fundingProjectOf(projectRecordOf("2026-01"))).toBeDefined();
  expect(fundingProjectOf(projectRecordOf("2026-12"))).toBeDefined();
  expect(fundingProjectOf(projectRecordOf("2027-06"))).toBeDefined();
});

it('refuses a funding cycle cap whose cycleId names no cycle month (spec/frontend/projections.md, "Award, funding and settlement status are independent facts")', () => {
  expect(fundingProjectOf(projectRecordOf(""))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("2026-13"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("2026-00"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("2026-1"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("26-01"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("2026/01"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("2026-01-01"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf(" 2026-01"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("202612"))).toBeUndefined();
});
