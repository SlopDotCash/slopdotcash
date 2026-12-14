// spec/contributor/mcpServer.md, "Public tools read only public data and check_earnings requires an authenticated contributor"
import { describe, expect, it } from "vitest";
import { formatEarningsReport } from "../src/mcp/protocol.ts";

describe("formatEarningsReport monthly awards", () => {
  it("does not call an awaiting-reservation monthly award claimed because a wallet is authorized", () => {
    const account = {
      githubUserId: "123",
      wallets: [{ chain: "base", authorized: true, publicReuse: true }],
      payments: [],
      monthlyAwards: [
        {
          projectId: "acme",
          period: "2026-11",
          chain: "base",
          network: "base-mainnet",
          assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
          assetDecimals: 6,
          grossBase: "1000000",
          feeBase: "0",
          netBase: "1000000",
          state: "awaiting-reservation",
        },
      ],
      balances: [],
      directTransfers: [],
    } as unknown as Parameters<typeof formatEarningsReport>[0];
    const report = formatEarningsReport(account);
    expect(report.awards).toHaveLength(1);
    expect(report.awards[0]?.claimed).toBe(false);
    expect(report.awards[0]?.claimStatus).toBe("awaiting-reservation");
  });
});
