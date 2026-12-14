// spec/contributor/mcpServer.md, "Public tools read only public data and check_earnings requires an authenticated contributor"
import { describe, expect, it } from "vitest";
import { formatEarningsReport } from "../src/mcp/protocol.ts";

type Account = Parameters<typeof formatEarningsReport>[0];

function accountWith(wallets: Account["wallets"]): Account {
  return {
    githubUserId: "101",
    wallets,
    payments: [],
    monthlyAwards: [
      {
        projectId: "relay",
        period: "2026-12",
        network: "solana-mainnet",
        chain: "solana",
        assetAddress: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        assetDecimals: 6,
        grossBase: "25000000",
        feeBase: "500000",
        netBase: "24500000",
        state: "awaiting-reservation",
      },
    ],
    balances: [],
    directTransfers: [],
    walletObservations: [],
  };
}

const wallet = {
  chain: "solana",
  claimId: "claim_sol_1",
  address: "SolanaWallet11111111111111111111111111111111",
  authorized: true,
  firstAuthorizedAt: "2026-11-10T00:00:00.000Z",
} as const;

describe("check_earnings monthly award claimed flag", () => {
  it("does not report an unreserved monthly award claimed when public reuse is refused or absent", () => {
    expect(formatEarningsReport(accountWith([{ ...wallet, publicReuse: false }])).awards[0]?.claimed).toBe(false);
    expect(formatEarningsReport(accountWith([wallet])).awards[0]?.claimed).toBe(false);
  });

  it("reports it claimed only with an authorized wallet that allows public reuse", () => {
    expect(formatEarningsReport(accountWith([{ ...wallet, publicReuse: true }])).awards[0]?.claimed).toBe(true);
    expect(formatEarningsReport(accountWith([{ ...wallet, authorized: false, publicReuse: true }])).awards[0]?.claimed).toBe(false);
  });
});
