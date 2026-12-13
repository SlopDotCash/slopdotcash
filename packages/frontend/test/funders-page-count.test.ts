// spec/settlement/vaultDeposits.md, "The funders read lists the newest 50 deposits with the full count and names a depositor only by one public, open, wallet-signed registration"
import { describe, expect, test } from "vitest";
import { fundersValid } from "../src/reads/funders.vibe";

const citation = 'spec/settlement/vaultDeposits.md, "The funders read lists the newest 50 deposits with the full count and names a depositor only by one public, open, wallet-signed registration"';

function deposit(n: number) {
  const tx = `0x${n.toString(16).padStart(64, "0")}`;
  return {
    id: `base-mainnet:${tx}:0`,
    projectId: "demo",
    network: "base-mainnet",
    transactionId: tx,
    transactionUrl: `https://basescan.org/tx/${tx}`,
    depositor: "0x1111111111111111111111111111111111111111",
    amountBase: "1000000",
    assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    assetDecimals: 6,
    depositedAt: "2026-12-01T00:00:00.000Z",
    name: null,
  };
}

function page(total: number, count: number) {
  return { projectId: "demo", total, deposits: Array.from({ length: count }, (_, i) => deposit(i + 1)) };
}

describe("funders page count", () => {
  test(`refuses a short page whose count claims more deposits (${citation})`, () => {
    expect(fundersValid("demo", page(2, 1) as never)).toBe(false);
    expect(fundersValid("demo", page(60, 49) as never)).toBe(false);
  });

  test(`refuses a page listing the same deposit twice (${citation})`, () => {
    const dup = page(2, 2);
    dup.deposits[1] = dup.deposits[0]!;
    expect(fundersValid("demo", dup as never)).toBe(false);
  });

  test(`accepts honest pages at and past the 50 cap (${citation})`, () => {
    expect(fundersValid("demo", page(0, 0) as never)).toBe(true);
    expect(fundersValid("demo", page(2, 2) as never)).toBe(true);
    expect(fundersValid("demo", page(50, 50) as never)).toBe(true);
    expect(fundersValid("demo", page(60, 50) as never)).toBe(true);
  });
});
