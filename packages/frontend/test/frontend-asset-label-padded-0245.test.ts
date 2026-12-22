// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { knownAsset, listedAsset, monthlyPoolUnfunded, networkLabel, SLOP_TOKEN } from "../src/kernels/assetText.ts";

describe("asset recording spelling", () => {
  it("names a padded asset the same as an ordinary one", () => {
    expect(networkLabel(" Base-Mainnet ")).toBe("Base");
    expect(monthlyPoolUnfunded({ committedMinor: 5n, fundingState: " Committed " as never })).toBe(false);
    expect(knownAsset({ network: " Robinhood-Mainnet ", assetAddress: ` ${SLOP_TOKEN} `, assetDecimals: 18 })?.symbol).toBe("SLOP");
    expect(listedAsset(" Robinhood-Mainnet " as never, ` ${SLOP_TOKEN} `)?.assetDecimals).toBe(18);
  });

  it("still names an ordinary asset as before", () => {
    expect(networkLabel("base-mainnet")).toBe("Base");
    expect(networkLabel("not-a-network")).toBe("not-a-network");
    expect(monthlyPoolUnfunded({ committedMinor: 5n, fundingState: "committed" })).toBe(false);
    expect(monthlyPoolUnfunded({ committedMinor: 0n, fundingState: "committed" })).toBe(true);
    expect(knownAsset({ network: "robinhood-mainnet", assetAddress: SLOP_TOKEN, assetDecimals: 18 })?.symbol).toBe("SLOP");
  });
});
