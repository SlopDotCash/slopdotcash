// spec/settlement/publicRecords.md, "Testnet rows appear only on staging"
import { describe, expect, it } from "vitest";
import { moneyReceived } from "../src/screens/profiles/profile.ts";

const direct = (network: string, amountMicro: string) => ({
  projectId: "alpha",
  contributionMonth: "2026-11",
  githubUserId: "42",
  login: "ada",
  network,
  chain: "base" as const,
  recipient: "0x0000000000000000000000000000000000000001",
  amountMicro,
  transactionId: `tx-${network}`,
  blockTime: "2026-12-01T00:00:00.000Z",
});

describe("profile money received", () => {
  it("does not count a testnet direct transfer as received money in production", () => {
    const total = moneyReceived({
      tier: "production",
      cycles: [],
      direct: [direct("base", "5000000"), direct("base-sepolia", "7000000")],
      vault: [],
    });
    expect(total).toBe(5000000n);
  });

  it("still counts a testnet direct transfer on staging", () => {
    const total = moneyReceived({
      tier: "staging",
      cycles: [],
      direct: [direct("base-sepolia", "7000000")],
      vault: [],
    });
    expect(total).toBe(7000000n);
  });
});
