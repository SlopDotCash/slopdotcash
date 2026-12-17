import { describe, expect, it } from "vitest";
import { rewardSymbol } from "../src/screens/setup/fields/rewardAsset.ts";
describe("unknown reward asset kind", () => {
  it("an unknown asset kind reads as the plain token label", () => {
    const selection = { network: "base", assetKind: "mystery", tokenSymbol: "" } as never;
    expect(rewardSymbol(selection)).toBe("token");
    expect(rewardSymbol({ network: "base", assetKind: "token", tokenSymbol: " ABC " })).toBe("ABC");
  });
});
