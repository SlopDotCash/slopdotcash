import { expect, it } from "vitest";
import { fundingProjectOf } from "../../src/screens/funding/vault/project.schema.ts";

const deploymentOf = (network: string, vault: string) => ({ network, vault, asset: "0x0000000000000000000000000000000000000001", owner: "0x0000000000000000000000000000000000000002" });

const projectRecordOf = (deployments: unknown) => ({
  id: "slop",
  slug: "slop",
  reward: { kind: "monthly-pool", monthlyCapMinor: "250000000" },
  escrow: { deployments },
});

it("reads funding deployments that name each vault once per network", () => {
  for (const deployments of [
    [],
    [deploymentOf("base", "0xAbC0000000000000000000000000000000000001")],
    [deploymentOf("base", "0xAbC0000000000000000000000000000000000001"), deploymentOf("base", "0xDef0000000000000000000000000000000000002")],
    [deploymentOf("base", "0xAbC0000000000000000000000000000000000001"), deploymentOf("arbitrum", "0xaBc0000000000000000000000000000000000001")],
    [deploymentOf("solana-mainnet", "SoL123"), deploymentOf("solana-mainnet", "sol123")],
  ]) {
    expect(fundingProjectOf(projectRecordOf(deployments))).toBeDefined();
  }
  expect(fundingProjectOf({ id: "slop", slug: "slop", reward: { kind: "monthly-pool", monthlyCapMinor: "250000000" } })).toBeDefined();
});

it("refuses funding deployments that name one vault twice, so its balance is not counted twice", () => {
  for (const deployments of [
    [deploymentOf("base", "0xAbC0000000000000000000000000000000000001"), deploymentOf("base", "0xaBc0000000000000000000000000000000000001")],
    [deploymentOf("solana-mainnet", "SoL123"), deploymentOf("base", "0xAbC0000000000000000000000000000000000001"), deploymentOf("solana-mainnet", "SoL123")],
  ]) {
    expect(fundingProjectOf(projectRecordOf(deployments))).toBeUndefined();
  }
});
