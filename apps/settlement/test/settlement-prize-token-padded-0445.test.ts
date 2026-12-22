// spec/settlement/prizePots.md, "A pot pays in the network's stablecoin or a reviewed project token"
import { describe, expect, it } from "vitest";
import { prizeTokenOf, prizeTokensOf } from "../src/kernels/prizeTokens.ts";

describe("prize token recording spelling", () => {
  it("names a padded prize token the same as an ordinary one", () => {
    expect(prizeTokenOf(" Robinhood-Mainnet ", " 0xFEB4E36FA4A2A494FF25AE4A63491E4C584A67AE ")?.symbol).toBe("SLOP");
    expect(prizeTokenOf(" BASE-MAINNET ", " 0x833589FCD6EDB6E08F4C7C32D4F71B54BDA02913 ")?.symbol).toBe("USDC");
    expect(prizeTokenOf(" Solana-Mainnet ", " EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v ")?.symbol).toBe("USDC");
    expect(prizeTokensOf(" Robinhood-Mainnet " as never)).toHaveLength(2);
  });

  it("still names an ordinary prize token as before", () => {
    expect(prizeTokenOf("robinhood-mainnet", "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae")?.symbol).toBe("SLOP");
    expect(prizeTokenOf("base-mainnet", "0x0000000000000000000000000000000000000000")).toBeUndefined();
    expect(prizeTokenOf("unknown-mainnet", "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae")).toBeUndefined();
  });
});
