// spec/settlement/octoberImport.md, "Planning computes the packet and writes nothing"
import { assert, describe, it } from "@effect/vitest";
import { registryTerms } from "../src/october/plan.ts";

const citation = 'spec/settlement/octoberImport.md, "Planning computes the packet and writes nothing"';
const elizaAsset = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

function elizaManifest(vault: string): string {
  return JSON.stringify({
    id: "eliza",
    status: "active",
    reward: {
      kind: "monthly-pool",
      chain: "solana",
      currency: "USDC",
      feeBasisPoints: 200,
      monthlyCapMinor: "1000000000",
      rewardStartAt: "2026-07-07T00:00:00.000Z",
    },
    escrow: {
      chain: "solana",
      effectiveCycle: "2026-10",
      feeMode: "deduct-from-gross",
      feeBasisPoints: 200,
      deployments: [{ network: "solana-mainnet", asset: elizaAsset, vault }],
    },
  });
}

describe("October guarded import Solana vault validation", () => {
  it(`rejects non-32-byte base58 Eliza vault addresses in registryTerms (${citation})`, () => {
    for (const badVault of ["1".repeat(33), "z".repeat(44), `1${"z".repeat(43)}`, `S1${"z".repeat(30)}`]) {
      assert.throws(() => registryTerms("eliza", elizaManifest(badVault)), /approved October rail/);
    }
  });

  it(`accepts exact 32-byte Solana Eliza vault addresses in registryTerms (${citation})`, () => {
    for (const validVault of ["1".repeat(32), "z".repeat(43), "9EyxVhhnCJH4QL5bDsRyukrkHFyitFMuf45UDdLxm4BY"]) {
      const terms = registryTerms("eliza", elizaManifest(validVault));
      assert.strictEqual(terms.vault, validVault);
      assert.strictEqual(terms.rail.network, "solana-mainnet");
    }
  });
});
