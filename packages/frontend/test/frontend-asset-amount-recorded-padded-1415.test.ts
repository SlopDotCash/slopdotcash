// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { formatAssetAmount } from "../src/kernels/assetText.ts";
const usdcBase = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const token = "0x1111111111111111111111111111111111111111";
const amountOf = (asset: unknown, named?: unknown) =>
  formatAssetAmount(1_500_000n, asset as Parameters<typeof formatAssetAmount>[1], named as Parameters<typeof formatAssetAmount>[2]);
describe("asset amount recording spelling", () => {
  it("names a padded asset the same as an ordinary one", () => {
    expect(amountOf({ network: " Base-Mainnet ", assetAddress: ` ${usdcBase} `, assetDecimals: 6 })).toBe("1.5 USDC");
    expect(amountOf(
      { network: " Robinhood-Mainnet ", assetAddress: ` ${token} `, assetDecimals: 6 },
      { kind: " Token ", symbol: " TOON ", decimals: 6, network: " Robinhood ", address: ` ${token} ` },
    )).toBe("1.5 $TOON");
    expect(amountOf({ network: "base-mainnet", assetAddress: ` ${token} `, assetDecimals: 6 })).toBe("1.5 token 0x1111…1111");
  });
  it("still names an ordinary asset as before", () => {
    expect(amountOf({ network: "base-mainnet", assetAddress: usdcBase, assetDecimals: 6 })).toBe("1.5 USDC");
    expect(amountOf(
      { network: "robinhood-mainnet", assetAddress: token, assetDecimals: 6 },
      { kind: "token", symbol: "TOON", decimals: 6, network: "robinhood", address: token },
    )).toBe("1.5 $TOON");
    expect(amountOf({ network: "base-mainnet", assetAddress: token, assetDecimals: 6 })).toBe("1.5 token 0x1111…1111");
  });
});
