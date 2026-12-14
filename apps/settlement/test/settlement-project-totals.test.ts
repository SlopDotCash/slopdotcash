// spec/settlement/money.md, "Token-2022 admission permits only immutable metadata and immutable token ownership"
import { assert, describe, it } from "@effect/vitest";
import { totalsByAsset } from "../src/public/funding.vibe";

const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

describe("totalsByAsset", () => {
  it('refuses one asset recorded with two decimals instead of summing base units across scales (spec/settlement/money.md, "Token-2022 admission permits only immutable metadata and immutable token ownership")', () => {
    assert.deepStrictEqual(
      totalsByAsset([
        { network: "base-mainnet", asset_address: usdc, asset_decimals: 6, gross_base: "1000000", fee_base: "20000", state: "paid" },
        { network: "base-mainnet", asset_address: usdc, asset_decimals: 6, gross_base: "500000", fee_base: "10000", state: "reserved" },
      ]),
      [{ network: "base-mainnet", assetAddress: usdc, assetDecimals: 6, totalNetPaidBase: "980000", payoutFeesPaidBase: "20000", reservedNetBase: "490000", reservedFeeBase: "10000" }],
    );
    assert.strictEqual(
      totalsByAsset([
        { network: "base-mainnet", asset_address: usdc, asset_decimals: 6, gross_base: "1000000", fee_base: "20000", state: "paid" },
        { network: "base-mainnet", asset_address: usdc, asset_decimals: 18, gross_base: "1000000000000000000", fee_base: "0", state: "paid" },
      ]),
      undefined,
    );
    assert.strictEqual(
      totalsByAsset([{ network: "base-mainnet", asset_address: usdc, asset_decimals: 37, gross_base: "100", fee_base: "0", state: "paid" }]),
      undefined,
    );
    assert.strictEqual(
      totalsByAsset([{ network: "base-mainnet", asset_address: usdc, asset_decimals: 6.5, gross_base: "100", fee_base: "0", state: "paid" }]),
      undefined,
    );
    assert.deepStrictEqual(
      totalsByAsset([
        { network: "base-mainnet", asset_address: usdc, asset_decimals: 6, gross_base: "100", fee_base: "0", state: "paid" },
        { network: "ethereum-mainnet", asset_address: usdc, asset_decimals: 18, gross_base: "100", fee_base: "0", state: "paid" },
      ])?.map((asset) => [asset.network, asset.assetDecimals]),
      [["base-mainnet", 6], ["ethereum-mainnet", 18]],
    );
  });
});
