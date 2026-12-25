// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { sponsorAssetForNetwork } from "../src/sponsors/terms.ts";

describe("sponsor network spelling reading", () => {
  it("reads a capitalised or padded robinhood as robinhood", () => {
    expect(sponsorAssetForNetwork("robinhood")).toBe("USDG");
    expect(sponsorAssetForNetwork("Robinhood" as never)).toBe("USDG");
    expect(sponsorAssetForNetwork(" robinhood " as never)).toBe("USDG");
    expect(sponsorAssetForNetwork("base")).toBe("USDC");
    expect(sponsorAssetForNetwork("solana")).toBe("USDC");
  });
});
