import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";

const recordOf = (network: unknown) => ({
  id: "slop",
  slug: "slop",
  name: "Slop",
  description: "Slop",
  status: "active",
  steward: { displayName: "Slop", github: { profileUrl: "https://github.com/SlopDotCash" } },
  links: { repository: "https://github.com/SlopDotCash/slopdotcash" },
  repositories: [],
  reward: { kind: "monthly-pool", monthlyCapMinor: "250000000", monthlyCapDisplay: "$250" },
  escrow: { deployments: [{ network, vault: "0x5e1f0000000000000000000000000000000000aa" }] },
});

it('reads a project whose escrow deployment network is a settlement network (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  for (const network of ["base-sepolia", "base-mainnet", "solana-devnet", "solana-testnet", "solana-mainnet", "robinhood-testnet", "robinhood-mainnet", "ethereum-sepolia", "ethereum"]) {
    expect(projectOf(recordOf(network))?.deployments).toEqual([{ network, vault: "0x5e1f0000000000000000000000000000000000aa" }]);
  }
  expect(projectOf({ ...recordOf("base-mainnet"), escrow: undefined })).toBeDefined();
});

it('refuses a project whose escrow deployment network names no settlement network, so its vault is not silently dropped from the pool (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  for (const network of ["base", "solana", "robinhood", "Base-Mainnet", " base-mainnet", "base-mainnet ", "", "mainnet", "ethereum-mainnet", "polygon-mainnet", "base_sepolia"]) {
    expect(projectOf(recordOf(network))).toBeUndefined();
  }
});
