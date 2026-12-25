import { describe, expect, it } from "vitest";
import { sponsorAssetForNetwork, type SponsorNetworkName } from "../src/sponsors/terms.ts";

describe("sponsor network spelling reading", () => {
  it("reads a padded or capitalised network as that network", () => {
    expect(sponsorAssetForNetwork("robinhood")).toBe("USDG");
    expect(sponsorAssetForNetwork(" Robinhood " as SponsorNetworkName)).toBe("USDG");
    expect(sponsorAssetForNetwork("ROBINHOOD" as SponsorNetworkName)).toBe("USDG");
    expect(sponsorAssetForNetwork("base")).toBe("USDC");
    expect(sponsorAssetForNetwork(" Solana " as SponsorNetworkName)).toBe("USDC");
  });
});
