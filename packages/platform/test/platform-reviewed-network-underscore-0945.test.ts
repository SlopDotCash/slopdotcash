import { describe, expect, it } from "vitest";
import { reviewedPrizeFactory, reviewedSolanaPrizeProgram } from "../src/chain/reviewed.ts";

describe("a reviewed network recorded with underscores or spaces", () => {
  it("still finds its reviewed deployment", () => {
    expect(reviewedPrizeFactory("base_mainnet")?.network).toBe("base-mainnet");
    expect(reviewedPrizeFactory(" Robinhood Mainnet ")?.network).toBe("robinhood-mainnet");
    expect(reviewedSolanaPrizeProgram(" Solana Mainnet ")?.network).toBe("solana-mainnet");
    expect(reviewedPrizeFactory("base-sepolia")).toBeUndefined();
  });
});
