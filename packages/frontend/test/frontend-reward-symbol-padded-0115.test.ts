// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { rewardNetwork, rewardSymbol } from "../src/screens/setup/fields/rewardAsset.ts";

describe("reward symbol recording spelling", () => {
  it("names a padded reward network the same as an ordinary one", () => {
    expect(rewardNetwork(" Base " as never)).toEqual(rewardNetwork("base"));
    expect(rewardSymbol({ network: " Base ", assetKind: " Native ", tokenSymbol: "" } as never)).toBe(rewardSymbol({ network: "base", assetKind: "native", tokenSymbol: "" }));
    expect(rewardSymbol({ network: "base", assetKind: " Token ", tokenSymbol: " SLOP " } as never)).toBe("SLOP");
  });

  it("still names an ordinary reward network as before", () => {
    expect(rewardSymbol({ network: "base", assetKind: "token", tokenSymbol: "SLOP" })).toBe("SLOP");
    expect(rewardSymbol({ network: "base", assetKind: "token", tokenSymbol: " " })).toBe("token");
    expect(rewardNetwork("not-a-chain" as never)).toBeUndefined();
  });
});
