// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { type RewardAssetSelection, rewardSymbol } from "../src/screens/setup/fields/rewardAsset.ts";

const selection = (network: string, assetKind: string, tokenSymbol = "ABC") =>
  ({ network, assetKind, tokenSymbol }) as Pick<RewardAssetSelection, "network" | "assetKind" | "tokenSymbol">;

describe("reward asset kind recorded padded or in another case", () => {
  it("keeps its own symbol", () => {
    expect(rewardSymbol(selection("base", " Token "))).toBe("ABC");
    expect(rewardSymbol(selection(" Base ", " NATIVE "))).toBe(rewardSymbol(selection("base", "native")));
    expect(rewardSymbol(selection("base", " Stablecoin "))).toBe(rewardSymbol(selection("base", "stablecoin")));
  });

  it("falls back for a blank or unknown kind", () => {
    expect(rewardSymbol(selection("base", " "))).toBe("token");
    expect(rewardSymbol(selection("base", "unknown"))).toBe("token");
  });
});
