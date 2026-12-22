// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { assetSymbol, formatRewardCapDisplay, formatRewardMinor, monthlyPoolUnfunded, networkLabel, paymentAssetSymbol } from "../src/kernels/assetText.ts";

describe("asset recording spelling", () => {
  it("names a padded asset the same as an ordinary one", () => {
    expect(networkLabel(" Base-Mainnet ")).toBe("Base");
    expect(assetSymbol({ kind: " Native " as never, symbol: " ETH " })).toBe("ETH");
    expect(formatRewardMinor(1000000n, { kind: " Stablecoin " as never, symbol: " USDC ", decimals: 6 })).toBe("$1");
    expect(formatRewardMinor(1000000n, { kind: " Token " as never, symbol: " SLOP ", decimals: 6 })).toBe("1 $SLOP");
    expect(formatRewardCapDisplay(" 100 OLD ", { kind: "token", symbol: "SLOP" })).toBe("100 $SLOP");
    expect(monthlyPoolUnfunded({ committedMinor: 5n, fundingState: " Committed " as never })).toBe(false);
    expect(paymentAssetSymbol(
      { network: " base-mainnet ", assetAddress: " 0xabcdef0000000000000000000000000000000001 ", assetDecimals: 6 },
      { kind: "token", network: " Base " as never, address: "0xABCDEF0000000000000000000000000000000001", symbol: "SLOP", decimals: 6 },
    )).toBe("$SLOP");
  });

  it("still names an ordinary asset as before", () => {
    expect(networkLabel("base-mainnet")).toBe("Base");
    expect(networkLabel("unknown")).toBe("unknown");
    expect(monthlyPoolUnfunded({ committedMinor: 5n, fundingState: "pledged" })).toBe(true);
    expect(monthlyPoolUnfunded({ committedMinor: 0n, fundingState: "committed" })).toBe(true);
    expect(formatRewardMinor(1000000n)).toBe("$1");
  });
});
