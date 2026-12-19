// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { type SponsorNetworkName, sponsorAssetForNetwork } from "../src/sponsors/terms.ts";

describe("sponsor asset for network", () => {
  it("a network in another case or padded still names its own asset", () => {
    expect(sponsorAssetForNetwork(" Robinhood " as SponsorNetworkName)).toBe("USDG");
    expect(sponsorAssetForNetwork("ROBINHOOD" as SponsorNetworkName)).toBe("USDG");
    expect(sponsorAssetForNetwork("robinhood")).toBe("USDG");
    expect(sponsorAssetForNetwork(" Base " as SponsorNetworkName)).toBe("USDC");
    expect(sponsorAssetForNetwork("solana")).toBe("USDC");
  });
});
