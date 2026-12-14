import { expect, it } from "vitest";
import { fundingProjectOf } from "../../src/screens/funding/vault/project.schema.ts";

const projectRecordOf = (network: unknown) => ({
  id: "slop",
  slug: "slop",
  reward: { kind: "monthly-pool", monthlyCapMinor: "250000000" },
  escrow: {
    chain: "base",
    deployments: [
      {
        network,
        vault: "0x5e1f0000000000000000000000000000000000aa",
        asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
        owner: "0x00000000000000000000000000000000000000a1",
      },
    ],
  },
});

it('reads a funding deployment whose network is a settlement network (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  for (const network of ["base-sepolia", "base-mainnet", "solana-devnet", "solana-testnet", "solana-mainnet", "robinhood-testnet", "robinhood-mainnet", "ethereum-sepolia", "ethereum"]) {
    expect(fundingProjectOf(projectRecordOf(network))).toBeDefined();
  }
});

it('refuses a funding deployment whose network names no settlement network (spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient")', () => {
  for (const network of ["base", "solana", "robinhood", "Base-Mainnet", " base-mainnet", "base-mainnet ", "", "mainnet", "ethereum-mainnet", "polygon-mainnet", "base_sepolia"]) {
    expect(fundingProjectOf(projectRecordOf(network))).toBeUndefined();
  }
});
