// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { sponsorAssetForNetwork, type SponsorNetworkName } from "../src/sponsors/terms.ts";

describe("sponsor asset reading", () => {
  it("names the asset of a padded sponsor network", () => {
    expect(sponsorAssetForNetwork(" robinhood " as SponsorNetworkName)).toBe("USDG");
    expect(sponsorAssetForNetwork(" base " as SponsorNetworkName)).toBe("USDC");
    expect(sponsorAssetForNetwork(" solana " as SponsorNetworkName)).toBe("USDC");
  });
});
