// spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"
import { describe, expect, it } from "vitest";
import { prizeExplorer } from "../src/screens/prizes/text.ts";

describe("prize explorer link", () => {
  it("links a plain vault address on each network", () => {
    expect(prizeExplorer("base-mainnet", `0x${"ab".repeat(20)}`)).toBe(`https://basescan.org/address/0x${"ab".repeat(20)}`);
    expect(prizeExplorer("robinhood-mainnet", `0x${"ab".repeat(20)}`)).toBe(`https://robinhoodchain.blockscout.com/address/0x${"ab".repeat(20)}`);
  });

  it("keeps the vault one address segment, as the Solana branch already does", () => {
    expect(prizeExplorer("base-mainnet", "../../tx/0xabc")).toBe("https://basescan.org/address/..%2F..%2Ftx%2F0xabc");
    expect(prizeExplorer("robinhood-mainnet", "0xabc?tab=1")).toBe("https://robinhoodchain.blockscout.com/address/0xabc%3Ftab%3D1");
    expect(prizeExplorer("base-mainnet", "0xabc#frag")).toBe("https://basescan.org/address/0xabc%23frag");
  });
});
