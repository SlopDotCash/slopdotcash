// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"; spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately"
import { describe, expect, test } from "vitest";
import { fundingAmount } from "../src/screens/setup/status/checks.ts";

describe("setup funding amount symbol", () => {
  test.each([
    ["USDC", "base", "1.5 USDC"],
    ["usdc", "base", "1.5 USDC"],
    ["Usdc", "base", "1.5 USDC"],
    [" $usdc ", "base", "1.5 USDC"],
    ["eth", "base", "1.5 ETH"],
    ["sol", "solana", "1.5 SOL"],
    ["OPEN", "base", "1.5 $OPEN"],
    ["open", "base", "1.5 $open"],
  ])('a known ticker spelled %s on %s reads as itself, not as a project token (spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none")', (symbol, network, expected) => {
    expect(fundingAmount("1500000", 6, symbol, network)).toBe(expected);
  });
});
