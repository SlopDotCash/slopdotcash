import { expect, it } from "vitest";
import { fundingProjectOf } from "../../src/screens/funding/vault/project.schema.ts";

const projectRecordOf = (decimals: unknown) => ({
  id: "slop",
  slug: "slop",
  reward: {
    kind: "monthly-pool",
    monthlyCapMinor: "250000000",
    asset: { network: "base-mainnet", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", decimals },
  },
});

it('reads a funding asset whose decimals fit the asset bound (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  expect(fundingProjectOf(projectRecordOf(0))).toBeDefined();
  expect(fundingProjectOf(projectRecordOf(6))).toBeDefined();
  expect(fundingProjectOf(projectRecordOf(18))).toBeDefined();
  expect(fundingProjectOf(projectRecordOf(36))).toBeDefined();
});

it('refuses a funding asset whose decimals pass the asset bound (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  expect(fundingProjectOf(projectRecordOf(37))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf(100))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf(-1))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf(6.5))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf(Number.POSITIVE_INFINITY))).toBeUndefined();
});
