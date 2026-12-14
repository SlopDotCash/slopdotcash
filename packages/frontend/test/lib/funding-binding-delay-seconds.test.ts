import { expect, it } from "vitest";
import { fundingProjectOf } from "../../src/screens/funding/vault/project.schema.ts";

const projectRecordOf = (bindingDelaySeconds: unknown) => ({
  id: "slop",
  slug: "slop",
  reward: { kind: "monthly-pool", monthlyCapMinor: "250000000" },
  escrow: {
    chain: "base",
    deployments: [
      {
        network: "base-mainnet",
        vault: "0x5e1f0000000000000000000000000000000000aa",
        asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
        owner: "0x0000000000000000000000000000000000000a11",
        bindingDelaySeconds,
      },
    ],
  },
});

it('reads a funding deployment whose binding delay is canonical seconds (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  expect(fundingProjectOf(projectRecordOf("0"))).toBeDefined();
  expect(fundingProjectOf(projectRecordOf("3600"))).toBeDefined();
  expect(fundingProjectOf(projectRecordOf("86400"))).toBeDefined();
  expect(fundingProjectOf(projectRecordOf(null))).toBeDefined();
});

it('refuses a funding deployment whose binding delay is not canonical seconds (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  expect(fundingProjectOf(projectRecordOf(""))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("03600"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("-1"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("1.5"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf(" 3600"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("+3600"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("0x10"))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf("soon"))).toBeUndefined();
});
