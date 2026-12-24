import { describe, expect, it } from "vitest";
import { isSolanaFeeNetwork, keptToText, wayKey } from "../src/wallets/fee/feeCalls.ts";

describe("a fee network recorded with underscores", () => {
  it("still reads as Solana and keys the same way", () => {
    expect(isSolanaFeeNetwork("solana_mainnet")).toBe(true);
    expect(isSolanaFeeNetwork("Solana Devnet")).toBe(true);
    expect(isSolanaFeeNetwork("solana-mainnet")).toBe(true);
    expect(isSolanaFeeNetwork("base_mainnet")).toBe(false);
    expect(isSolanaFeeNetwork("solana")).toBe(false);
    expect(wayKey({ network: "Base_Mainnet", token: "0xABC" })).toBe("base-mainnet:0xabc");
    expect(wayKey({ network: "base-mainnet", token: "0xabc" })).toBe("base-mainnet:0xabc");
  });
  it("still names where a SLOP fee is kept", () => {
    expect(keptToText("SLOP" as never)).toBe("the burn address");
    expect(keptToText("slop")).toBe("the burn address");
    expect(keptToText("stable")).toBe("Slop's fee wallet");
  });
});
