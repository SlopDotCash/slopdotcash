// spec/settlement/vaultDeposits.md, "The funders read lists the newest 50 deposits with the full count and names a depositor only by one public, open, wallet-signed registration"
import { describe, expect, it } from "vitest";
import { fundersValid } from "../src/reads/funders.vibe";
import type { ProjectDeposits } from "../src/reads/funders.vibe";

function deposit(index: number): ProjectDeposits["deposits"][number] {
  return {
    id: `base-mainnet:0x${index.toString(16).padStart(64, "0")}:0`,
    projectId: "eliza",
    network: "base-mainnet",
    chain: "base",
    vault: "0x4444444444444444444444444444444444444444",
    depositor: "0x1111111111111111111111111111111111111111",
    githubLogin: null,
    amountBase: "1000000",
    assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    assetDecimals: 6,
    transactionId: `0x${index.toString(16).padStart(64, "0")}`,
    depositedAt: "2026-12-06T00:01:00.000Z",
  };
}

function read(count: number, total = count): ProjectDeposits {
  return {
    projectId: "eliza",
    deposits: Array.from({ length: count }, (_, index) => deposit(index + 1)),
    total,
    servedAt: "2026-12-06T00:10:00.000Z",
  };
}

describe("funders read", () => {
  it("lists the newest fifty deposits at most, with the full count", () => {
    expect(fundersValid(read(50, 80), "eliza")).toBe(true);
    expect(fundersValid(read(51, 80), "eliza")).toBe(false);
  });

  it("lists each deposit once", () => {
    const base = read(2);
    const duplicated = { ...base, deposits: [base.deposits[0], { ...base.deposits[1], id: base.deposits[0].id }] };
    expect(fundersValid(duplicated, "eliza")).toBe(false);
    expect(fundersValid(read(2), "eliza")).toBe(true);
  });
});
