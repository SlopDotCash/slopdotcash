// spec/frontend/recordPages.md, "A member's row shows their name only when they chose to be named, and every other row is unnamed and still counted"
import { describe, expect, it } from "vitest";
import { receiptsFrom, type VaultPayment } from "../src/release/record/receipts.ts";

const citation = 'spec/frontend/recordPages.md, "A member\'s row shows their name only when they chose to be named, and every other row is unnamed and still counted"';
const USDC_SOL = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

function loginShown(login: string): string | null | undefined {
  const payment: VaultPayment = {
    id: "p-nov",
    projectId: "feed",
    network: "solana-mainnet",
    month: "2026-11",
    asset: USDC_SOL,
    decimals: 6,
    net: 375_840_000n,
    tx: "sigNov",
    indexedAt: "2026-12-06T01:05:24.099Z",
  };
  const [item] = receiptsFrom({
    payments: [payment],
    recipients: new Map([[payment.id, { actor: "222", login }]]),
    projects: new Map([["feed", { name: "Feed" }]]),
    totals: new Map([[`feed|solana-mainnet|${USDC_SOL}`, { paid: 483_400_000n, fees: 9_865_000n, reserved: 102_326_112n }]]),
    confirmed: new Set([`${payment.network}:${payment.tx}`]),
    now: new Date("2026-12-07T01:48:02.661Z"),
  });
  return item?.recipients[0]?.login;
}

describe("Release receipt recipient login", () => {
  it(`shows no name for a login ending in a hyphen, which no GitHub account can hold (${citation})`, () => {
    expect(loginShown("octo-")).toBeNull();
    expect(loginShown("a-")).toBeNull();
    expect(loginShown("octo--cat")).toBeNull();
  });

  it(`still shows a GitHub-shaped login (${citation})`, () => {
    expect(loginShown("octo-cat")).toBe("octo-cat");
    expect(loginShown("a")).toBe("a");
  });
});
