// spec/contributor/mcpServer.md, "Public tools read only public data and check_earnings requires an authenticated contributor"
import { describe, expect, it } from "vitest";
import type { PaymentsAccount } from "@repo/ports/settlement";
import { formatEarningsReport } from "../src/mcp/protocol.ts";

function account(publicReuse: boolean | undefined): PaymentsAccount {
  return {
    githubUserId: "123",
    wallets: [{ chain: "base", claimId: "claim-1", address: "0x0000000000000000000000000000000000000001", authorized: true, publicReuse, firstAuthorizedAt: null }],
    payments: [],
    monthlyAwards: [{
      projectId: "example",
      period: "2026-11",
      network: "base-mainnet",
      assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
      assetDecimals: 6,
      grossBase: "1000000",
      feeBase: "0",
      netBase: "1000000",
      state: "awaiting-reservation",
      chain: "base",
    }],
    balances: [],
    directTransfers: [],
    walletObservations: [],
  };
}

describe("check_earnings monthly award claim", () => {
  it("an authorized wallet without public reuse does not make a monthly award appear claimed", () => {
    expect(formatEarningsReport(account(undefined)).awards[0]?.claimed).toBe(false);
    expect(formatEarningsReport(account(false)).awards[0]?.claimed).toBe(false);
  });

  it("an authorized wallet with public reuse still reports the monthly award claimed", () => {
    expect(formatEarningsReport(account(true)).awards[0]?.claimed).toBe(true);
  });
});
