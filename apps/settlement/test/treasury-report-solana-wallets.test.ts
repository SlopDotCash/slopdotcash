// spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"
import { assert, describe, it } from "@effect/vitest";
import { parseTreasuryRegistry } from "../src/kernels/treasuryReport.ts";

const citation = 'spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"';

function registryWith(overrides: {
  readonly treasury?: readonly string[];
  readonly teamWallets?: readonly string[];
  readonly insiders?: readonly string[];
}) {
  return {
    schemaVersion: "1",
    firstMonth: "2027-01",
    treasury: overrides.treasury ?? ["0x96028De971a9D37404F5030F6284b40640E2D1a2"],
    teamWallets: overrides.teamWallets ?? [],
    pools: [
      {
        projectId: "alpha",
        team: false,
        basis: "outside-match",
        fromMonth: "2027-01",
        throughMonth: null,
        insiders: overrides.insiders ?? [],
      },
    ],
  };
}

describe("parseTreasuryRegistry Solana wallet byte-length enforcement", () => {
  it(`rejects 33-byte base58 strings in treasury, teamWallets, and pool insiders (${citation})`, () => {
    for (const badWallet of ["1".repeat(33), "z".repeat(44), `1${"z".repeat(43)}`]) {
      assert.throws(() => parseTreasuryRegistry(registryWith({ treasury: [badWallet] })), /treasury wallet .* is not an EVM or Solana address/);
      assert.throws(() => parseTreasuryRegistry(registryWith({ teamWallets: [badWallet] })), /team wallet .* is not an EVM or Solana address/);
      assert.throws(() => parseTreasuryRegistry(registryWith({ insiders: [badWallet] })), /pool alpha insider wallet .* is not an EVM or Solana address/);
    }
  });

  it(`accepts exact 32-byte Solana addresses and EVM addresses while preserving Solana case (${citation})`, () => {
    const solanaUsdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    const zeroKey = "1".repeat(32);
    const maxKey43 = "z".repeat(43);
    const parsed = parseTreasuryRegistry(
      registryWith({
        treasury: ["0x96028De971a9D37404F5030F6284b40640E2D1a2", solanaUsdc],
        teamWallets: [zeroKey],
        insiders: [maxKey43],
      }),
    );
    assert.deepStrictEqual(parsed.treasury, ["0x96028de971a9d37404f5030f6284b40640e2d1a2", solanaUsdc]);
    assert.deepStrictEqual(parsed.teamWallets, [zeroKey]);
    assert.deepStrictEqual(parsed.pools[0]?.insiders, [maxKey43]);
  });
});
