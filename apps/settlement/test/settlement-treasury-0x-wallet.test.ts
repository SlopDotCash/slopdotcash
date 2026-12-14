// spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"
import { assert, describe, it } from "@effect/vitest";
import { parseTreasuryRegistry } from "../src/kernels/treasuryReport.ts";

const citation = 'spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"';

function registryWith(insiders: readonly string[]) {
  return {
    schemaVersion: "1",
    firstMonth: "2027-01",
    treasury: [],
    teamWallets: [],
    pools: [
      {
        projectId: "alpha",
        team: false,
        basis: "outside-match",
        fromMonth: "2027-01",
        throughMonth: null,
        insiders,
      },
    ],
  };
}

describe("parseTreasuryRegistry EVM wallet prefix spelling", () => {
  it(`canonicalises a 0X-prefixed EVM wallet to the same key as its 0x spelling (${citation})`, () => {
    const lower = "0x96028de971a9d37404f5030f6284b40640e2d1a2";
    const parsed = parseTreasuryRegistry(registryWith([lower.replace("0x", "0X"), lower]));
    assert.deepStrictEqual(parsed.pools[0]?.insiders, [lower]);
  });

  it(`preserves Solana wallet case (${citation})`, () => {
    const solanaUsdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    const parsed = parseTreasuryRegistry(registryWith([solanaUsdc]));
    assert.deepStrictEqual(parsed.pools[0]?.insiders, [solanaUsdc]);
  });
});
