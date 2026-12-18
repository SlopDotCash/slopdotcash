// spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"
import { describe, expect, it } from "vitest";
import { prizeExplorer } from "../src/screens/prizes/text.ts";

describe("prize vault explorer link", () => {
  it("trims surrounding space from the vault address on every network", () => {
    const evm = `0x${"ab".repeat(20)}`;
    expect(prizeExplorer("base-mainnet", ` ${evm} `)).toBe(`https://basescan.org/address/${evm}`);
    expect(prizeExplorer("robinhood-mainnet", `\t${evm}\n`)).toBe(`https://robinhoodchain.blockscout.com/address/${evm}`);
    const solana = "11111111111111111111111111111111";
    expect(prizeExplorer("solana-mainnet", ` ${solana} `)).toBe(`https://explorer.solana.com/address/${solana}`);
  });

  it("keeps an unpadded vault address unchanged", () => {
    const evm = `0x${"cd".repeat(20)}`;
    expect(prizeExplorer("base-mainnet", evm)).toBe(`https://basescan.org/address/${evm}`);
  });
});
