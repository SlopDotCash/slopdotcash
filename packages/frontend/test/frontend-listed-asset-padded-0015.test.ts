// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { listedAsset } from "../src/kernels/assetText.ts";
const usdc = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
describe("listed asset recorded with a padded address", () => {
  it("still names its decimals", () => {
    const ordinary = { network: "base-mainnet", assetAddress: usdc, assetDecimals: 6 };
    expect(listedAsset("base-mainnet", usdc)).toEqual(ordinary);
    expect(listedAsset("base-mainnet", ` ${usdc} `)).toEqual(ordinary);
    expect(listedAsset("base-mainnet", `\t${usdc}\n`)).toEqual(ordinary);
  });
  it("still names nothing unlisted", () => {
    expect(listedAsset("base-mainnet", " 0x0000000000000000000000000000000000000001 ")).toBeUndefined();
    expect(listedAsset("base-mainnet", "   ")).toBeUndefined();
  });
});
