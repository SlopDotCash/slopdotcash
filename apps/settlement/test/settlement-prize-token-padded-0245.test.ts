// spec/settlement/prizePots.md, "A pot pays in the network's stablecoin or a reviewed project token"
import { describe, expect, it } from "vitest";
import { prizeTokenOf, prizeTokensOf } from "../src/kernels/prizeTokens.ts";

const SLOP = "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae";

describe("prize token recording spelling", () => {
  it("names a padded prize token the same as an ordinary one", () => {
    expect(prizeTokenOf(" Robinhood-Mainnet ", ` ${SLOP.toUpperCase()} `)?.symbol).toBe("SLOP");
    expect(prizeTokensOf(" Robinhood-Mainnet " as never)).toEqual(prizeTokensOf("robinhood-mainnet"));
  });

  it("still names an ordinary prize token as before", () => {
    expect(prizeTokenOf("robinhood-mainnet", SLOP)?.symbol).toBe("SLOP");
    expect(prizeTokenOf("robinhood-mainnet", "0x0000000000000000000000000000000000000000")).toBeUndefined();
    expect(prizeTokenOf("not-a-network", SLOP)).toBeUndefined();
  });
});
