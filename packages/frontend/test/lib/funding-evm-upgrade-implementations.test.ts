// spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { FundingProject } from "../../src/screens/funding/vault/project.schema.ts";

const decode = Schema.decodeUnknownResult(FundingProject);
const digest = "a".repeat(64);
const upgrade = { vaultImplementation: "0xvaultimpl", vaultImplementationCodeSha256: digest, factoryImplementation: "0xfactoryimpl", factoryImplementationCodeSha256: digest };
const deployment = { network: "base-mainnet", vault: "0xvault", asset: "0xasset", owner: "0xowner", evmUpgrade: upgrade };
const project = (dep: unknown) => ({ id: "demo", slug: "demo", reward: { kind: "monthly-pool" }, escrow: { deployments: [dep] } });

it("reads a funding deployment whose upgrade implementations are named, or with no upgrade", () => {
  expect(Result.isSuccess(decode(project(deployment)))).toBe(true);
  expect(Result.isSuccess(decode(project({ ...deployment, evmUpgrade: null })))).toBe(true);
  const { evmUpgrade: _omitted, ...withoutUpgrade } = deployment;
  expect(Result.isSuccess(decode(project(withoutUpgrade)))).toBe(true);
});

it("refuses a funding deployment with a blank or padded upgrade implementation", () => {
  for (const field of ["vaultImplementation", "factoryImplementation"] as const) {
    for (const bad of ["", " ", " 0ximpl", "0ximpl ", 42, null]) {
      expect(Result.isSuccess(decode(project({ ...deployment, evmUpgrade: { ...upgrade, [field]: bad } })))).toBe(false);
    }
  }
});
