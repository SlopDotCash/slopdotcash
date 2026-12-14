import { expect, it } from "vitest";
import { fundingProjectOf } from "../../src/screens/funding/vault/project.schema.ts";

const projectRecordOf = (deployment: Record<string, unknown> = {}) => ({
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
        owner: "0x00000000000000000000000000000000000000a1",
        ...deployment,
      },
    ],
  },
});

const upgradeOf = (vaultImplementationCodeSha256: unknown, factoryImplementationCodeSha256: unknown = "e".repeat(64)) => ({
  evmUpgrade: {
    vaultImplementation: "0x00000000000000000000000000000000000000a6",
    vaultImplementationCodeSha256,
    factoryImplementation: "0x00000000000000000000000000000000000000a7",
    factoryImplementationCodeSha256,
  },
});

it('reads a funding deployment whose code hashes are sha-256 digests (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  expect(fundingProjectOf(projectRecordOf())).toBeDefined();
  expect(fundingProjectOf(projectRecordOf({ codeSha256: null, factoryCodeSha256: null, evmUpgrade: null }))).toBeDefined();
  expect(fundingProjectOf(projectRecordOf({ codeSha256: "d".repeat(64), factoryCodeSha256: "c".repeat(64) }))).toBeDefined();
  expect(fundingProjectOf(projectRecordOf({ codeSha256: "afb62459ccdd87d344b8bfa367c8dc49586323316bb8a51f1dfbe753336c0509" }))).toBeDefined();
  expect(fundingProjectOf(projectRecordOf(upgradeOf("a".repeat(64), "b".repeat(64))))).toBeDefined();
});

it('refuses a funding deployment whose code hash is no sha-256 digest (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  expect(fundingProjectOf(projectRecordOf({ codeSha256: "" }))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf({ codeSha256: "d".repeat(63) }))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf({ codeSha256: "d".repeat(65) }))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf({ codeSha256: "D".repeat(64) }))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf({ codeSha256: `0x${"d".repeat(64)}` }))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf({ factoryCodeSha256: "not-a-hash" }))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf({ factoryCodeSha256: "g".repeat(64) }))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf(upgradeOf("a".repeat(63))))).toBeUndefined();
  expect(fundingProjectOf(projectRecordOf(upgradeOf("a".repeat(64), ` ${"b".repeat(64)}`)))).toBeUndefined();
});
