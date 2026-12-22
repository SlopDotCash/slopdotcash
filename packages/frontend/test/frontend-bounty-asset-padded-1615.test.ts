// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { assetBaseUnits, rewardAssetChoice } from "../src/flows/security/bountyAsset.ts";

const choice = (pad: (value: string) => string, assetKind: string) =>
  rewardAssetChoice({
    network: pad("base") as never, assetKind: pad(assetKind) as never,
    tokenAddress: "0x1111111111111111111111111111111111111111", tokenSymbol: "TOK",
  });
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("bounty asset recording spelling", () => {
  it("reads a padded asset choice the same as an ordinary one", () => {
    for (const kind of ["stablecoin", "native", "token"]) {
      expect(choice(padded, kind)).toEqual(choice(plain, kind));
      expect(choice(plain, kind).kind).toBe("asset");
    }
    expect(choice(plain, "weird").kind).toBe("invalid");
  });

  it("reads a padded amount the same as an ordinary one", () => {
    expect(assetBaseUnits(" 1.5 ", 6)).toEqual({ kind: "units", minor: "1500000" });
    expect(assetBaseUnits(" 1.5.2 ", 6).kind).toBe("invalid");
  });
});
