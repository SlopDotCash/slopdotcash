// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { sponsorAssetForNetwork, type SponsorNetworkName } from "../src/sponsors/terms.ts";

describe("sponsor network spelling reading", () => {
  it("binds a capitalised or padded robinhood programme to USDG", () => {
    expect(sponsorAssetForNetwork("robinhood")).toBe("USDG");
    expect(sponsorAssetForNetwork("Robinhood" as SponsorNetworkName)).toBe("USDG");
    expect(sponsorAssetForNetwork(" robin-hood " as SponsorNetworkName)).toBe("USDG");
    expect(sponsorAssetForNetwork("base")).toBe("USDC");
    expect(sponsorAssetForNetwork("Solana" as SponsorNetworkName)).toBe("USDC");
    expect(sponsorAssetForNetwork("ethereum")).toBe("USDC");
  });
});
