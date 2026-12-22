// spec/settlement/prizePots.md, "A pot pays in the network's stablecoin or a reviewed project token"
import { describe, expect, it } from "vitest";
import { prizeTokenOf, prizeTokensOf } from "../src/kernels/prizeTokens.ts";

const slop = "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae";

describe("prize token recording spelling", () => {
  it("names a padded prize token the same as an ordinary one", () => {
    expect(prizeTokensOf(" Robinhood-Mainnet " as never)).toEqual(prizeTokensOf("robinhood-mainnet"));
    expect(prizeTokenOf(" Robinhood-Mainnet ", ` ${slop.toUpperCase()} `)).toEqual(prizeTokenOf("robinhood-mainnet", slop));
    const solanaStable = prizeTokensOf("solana-mainnet")[0];
    expect(prizeTokenOf(" SOLANA-MAINNET ", ` ${solanaStable.address} `)).toEqual(solanaStable);
  });

  it("still names an ordinary prize token as before", () => {
    expect(prizeTokenOf("robinhood-mainnet", slop)?.symbol).toBe("SLOP");
    expect(prizeTokenOf("robinhood-mainnet", `0x${"0".repeat(40)}`)).toBeUndefined();
    expect(prizeTokenOf("unknown-mainnet", slop)).toBeUndefined();
    expect(prizeTokensOf("unknown-mainnet" as never)).toEqual([]);
  });
});
