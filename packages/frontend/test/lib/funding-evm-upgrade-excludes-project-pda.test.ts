import { expect, it } from "vitest";
import { fundingProjectOf } from "../../src/screens/funding/vault/project.schema.ts";

const projectOfFields = (deployment: Record<string, unknown>) => ({
  id: "demo",
  slug: "demo",
  reward: { kind: "monthly-pool" },
  escrow: { deployments: [{ network: "solana-mainnet", vault: "vault", asset: "mint", owner: "owner", ...deployment }] },
});

it('reads a funding deployment where a funding evm upgrade excludes a project pda (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  expect(fundingProjectOf(projectOfFields({ evmUpgrade: { vaultImplementation: "vault-impl", vaultImplementationCodeSha256: "aa", factoryImplementation: "factory-impl", factoryImplementationCodeSha256: "bb" }, programId: null, projectPda: null }))).toBeDefined();
  expect(fundingProjectOf(projectOfFields({ programId: "program", projectPda: "project" }))).toBeDefined();
  expect(fundingProjectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a funding deployment where a funding evm upgrade excludes a project pda does not hold (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  expect(fundingProjectOf(projectOfFields({ evmUpgrade: { vaultImplementation: "vault-impl", vaultImplementationCodeSha256: "aa", factoryImplementation: "factory-impl", factoryImplementationCodeSha256: "bb" }, projectPda: "project" }))).toBeUndefined();
});
