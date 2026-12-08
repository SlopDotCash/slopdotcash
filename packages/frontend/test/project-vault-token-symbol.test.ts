// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { formatAssetAmount } from "../src/kernels/assetText.ts";

const flyaiVault = { network: "robinhood-mainnet", assetAddress: "0x0088ce7905025c4b5ea1d49ab6179b6aaadb3b9c", assetDecimals: 18 };
const flyai = { kind: "token", network: "robinhood", symbol: "FLYAI", decimals: 18, address: "0x0088ce7905025c4b5ea1d49ab6179b6aaadb3b9c" } as const;

describe("project vault row unit", () => {
  it("names the project's own token like the monthly cap line does", () => {
    expect(formatAssetAmount(530_000_000_000_000_000_000_000n, flyaiVault, flyai)).toBe("530,000 $FLYAI");
    expect(formatAssetAmount(0n, flyaiVault, flyai)).toBe("0 $FLYAI");
  });

  it("keeps the address fallback when the named asset does not match the snapshot", () => {
    expect(formatAssetAmount(5n, flyaiVault, { ...flyai, address: "0x0000000000000000000000000000000000000001" })).toBe(
      "0.000000000000000005 token 0x0088…3b9c",
    );
    expect(formatAssetAmount(5n, { ...flyaiVault, assetDecimals: 6 }, flyai)).toBe("0.000005 token 0x0088…3b9c");
    expect(formatAssetAmount(5n, flyaiVault)).toBe("0.000000000000000005 token 0x0088…3b9c");
    expect(formatAssetAmount(5n, { ...flyaiVault, network: "base-mainnet" }, flyai)).toBe("0.000000000000000005 token 0x0088…3b9c");
  });

  it("keeps a reviewed stablecoin name ahead of a named token", () => {
    const usdc = { network: "base-mainnet", assetAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", assetDecimals: 6 };
    expect(formatAssetAmount(1_500_000n, usdc, { kind: "token", network: "base", symbol: "FAKE", decimals: 6, address: usdc.assetAddress })).toBe("1.5 USDC");
  });
});
