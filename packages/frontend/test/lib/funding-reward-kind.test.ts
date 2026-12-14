import { expect, it } from "vitest";
import { fundingProjectOf } from "../../src/screens/funding/vault/project.schema.ts";

const projectRecordOf = (kind: unknown) => ({
  id: "slop",
  slug: "slop",
  reward: { kind, monthlyCapMinor: "250000000" },
  escrow: { chain: "base", deployments: [] },
});

it('reads a funding reward whose kind is a published reward kind (spec/frontend/projections.md, "Award, funding and settlement status are independent facts")', () => {
  expect(fundingProjectOf(projectRecordOf("monthly-pool"))).toBeDefined();
  expect(fundingProjectOf(projectRecordOf("external-prize-share"))).toBeDefined();
});

it('refuses a funding reward whose kind is not a published reward kind (spec/frontend/projections.md, "Award, funding and settlement status are independent facts")', () => {
  expect(fundingProjectOf(projectRecordOf(""))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("monthly_pool"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("Monthly-Pool"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("monthly-pool "))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("external-prize"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("points-only"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("security-bounty"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("prize"))).toBeUndefined();
});
