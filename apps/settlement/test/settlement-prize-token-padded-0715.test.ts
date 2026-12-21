import { describe, expect, it } from "vitest";
import { prizeTokenOf } from "../src/kernels/prizeTokens.ts";

describe("prize tokens", () => {
  it("matches a padded network and address", () => {
    expect(prizeTokenOf(" robinhood-mainnet ", " 0xFEB4E36FA4A2A494FF25AE4A63491E4C584A67AE ")?.symbol).toBe("SLOP");
    expect(prizeTokenOf("Robinhood-Mainnet", "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae")?.symbol).toBe("SLOP");
    expect(prizeTokenOf("nowhere", "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae")).toBeUndefined();
    expect(prizeTokenOf("solana-mainnet", "  ")).toBeUndefined();
  });
});
