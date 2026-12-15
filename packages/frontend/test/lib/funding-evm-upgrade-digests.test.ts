// spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { FundingProject } from "../../src/screens/funding/vault/project.schema.ts";

const decode = Schema.decodeUnknownResult(FundingProject);
const digest = "acbf80a759a3ee33794e0fc51d4cd5cddaa72a040da2849555761044550084e3";
const project = (evmUpgrade: unknown) => ({
  id: "demo", slug: "demo", reward: { kind: "monthly-pool" },
  escrow: { deployments: [{ network: "base-mainnet", vault: "0xvault", asset: "0xasset", owner: "0xowner", evmUpgrade }] },
});
const upgrade = (vaultDigest: unknown, factoryDigest: unknown) => ({
  vaultImplementation: "0ximpl", vaultImplementationCodeSha256: vaultDigest,
  factoryImplementation: "0xfactory", factoryImplementationCodeSha256: factoryDigest,
});

it("reads a funding deployment whose evm upgrade digests are sha256 digests", () => {
  expect(Result.isSuccess(decode(project(null)))).toBe(true);
  expect(Result.isSuccess(decode(project(upgrade(digest, digest))))).toBe(true);
});

it("refuses a funding deployment whose evm upgrade digest is no sha256 digest", () => {
  for (const bad of ["", "yes", digest.toUpperCase(), digest.slice(1), digest + "0", "0x" + digest, "g".repeat(64), "a".repeat(40), 42, null]) {
    expect(Result.isSuccess(decode(project(upgrade(bad, digest))))).toBe(false);
    expect(Result.isSuccess(decode(project(upgrade(digest, bad))))).toBe(false);
  }
});
