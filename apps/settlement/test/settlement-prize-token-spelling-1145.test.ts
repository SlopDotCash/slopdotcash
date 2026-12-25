// spec/settlement/prizePots.md, "A pot pays in the network's stablecoin or a reviewed project token"
import { describe, expect, it } from "vitest";
import { prizeTokenOf } from "../src/kernels/prizeTokens.ts";

describe("prize token spelling reading", () => {
  it("finds the reviewed token under a capitalised, underscored or padded recording", () => {
    expect(prizeTokenOf("robinhood-mainnet", "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae")?.symbol).toBe("SLOP");
    expect(prizeTokenOf("Robinhood_Mainnet", " 0xFEB4E36FA4A2A494FF25AE4A63491E4C584A67AE ")?.symbol).toBe("SLOP");
    expect(prizeTokenOf("ethereum-mainnet", "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae")).toBeUndefined();
    expect(prizeTokenOf("robinhood-mainnet", "0x0000000000000000000000000000000000000001")).toBeUndefined();
  });
});
