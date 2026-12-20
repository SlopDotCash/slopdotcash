import { describe, expect, it } from "vitest";
import { rewardSymbol } from "../src/screens/setup/fields/rewardAsset.ts";

describe("reward asset symbol", () => {
  it("names each known kind in its own asset", () => {
    expect(rewardSymbol({ network: "base", assetKind: "stablecoin", tokenSymbol: "" })).toBe("USDC");
    expect(rewardSymbol({ network: "solana", assetKind: "native", tokenSymbol: "" })).toBe("SOL");
    expect(rewardSymbol({ network: "base", assetKind: "token", tokenSymbol: " SLOP " })).toBe("SLOP");
  });

  it("names an unknown kind by its token symbol instead of throwing", () => {
    expect(rewardSymbol({ network: "base", assetKind: "mystery" as never, tokenSymbol: " SLOP " })).toBe("SLOP");
    expect(rewardSymbol({ network: "base", assetKind: "mystery" as never, tokenSymbol: "  " })).toBe("token");
  });
});
