// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { assetSymbol, formatAssetAmount, formatRewardMinor, monthlyPoolUnfunded, networkLabel, paymentAssetSymbol } from "../src/kernels/assetText.ts";

describe("asset text recording spelling", () => {
  it("reads a padded network, kind and symbol the same as an ordinary one", () => {
    expect(networkLabel(" Base-Mainnet ")).toBe("Base");
    expect(networkLabel(" Solana-Mainnet ")).toBe("Solana");
    expect(networkLabel(" custom-net ")).toBe("custom-net");
    expect(assetSymbol({ kind: " Token ", symbol: " $SLOP " } as never)).toBe(assetSymbol({ kind: "token", symbol: "$SLOP" }));
    expect(assetSymbol({ kind: "token", symbol: "$SLOP" })).toBe("$SLOP");
    expect(formatRewardMinor(1_000_000n, { kind: " Stablecoin ", symbol: " USDC ", decimals: 6 } as never)).toBe("$1");
    expect(monthlyPoolUnfunded({ committedMinor: 5n, fundingState: " Committed " } as never)).toBe(false);
    expect(monthlyPoolUnfunded({ committedMinor: 5n, fundingState: " Pledged " } as never)).toBe(true);
  });

  it("reads a padded asset address the same as an ordinary one", () => {
    const named = { kind: "token", symbol: "SLOP", decimals: 18, network: " Base ", address: "0xabc" } as never;
    expect(paymentAssetSymbol({ network: " Base-Mainnet ", assetAddress: " 0xABC ", assetDecimals: 18 }, named)).toBe("$SLOP");
    expect(formatAssetAmount(1_000_000n, { network: "unknown", assetAddress: " 0x1234567890abcdef ", assetDecimals: 6 })).toBe("1 token 0x1234…cdef");
  });
});
