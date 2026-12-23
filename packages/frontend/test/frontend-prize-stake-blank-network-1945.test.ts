// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import type { PrizePot } from "@repo/settlement/client";
import { describe, expect, it } from "vitest";
import { stakeText } from "../src/screens/prizes/text.ts";
const potOn = (network: string): PrizePot =>
  ({
    status: "registered",
    network,
    token: "0x1234567890abcdef1234567890abcdef12345678",
    statedAmount: "1000000",
  }) as unknown as PrizePot;
describe("prize stake text network naming", () => {
  it("names an unknown network for a blank record and the label for a padded one", () => {
    expect(stakeText(potOn(""))).toBe("1 token 0x1234\u20265678 on an unknown network");
    expect(stakeText(potOn("   "))).toBe("1 token 0x1234\u20265678 on an unknown network");
    expect(stakeText(potOn(" base-mainnet "))).toBe("1 token 0x1234\u20265678 on Base");
    expect(stakeText(potOn("BASE-MAINNET"))).toBe("1 token 0x1234\u20265678 on Base");
  });
  it("still names a canonical network as before", () => {
    expect(stakeText(potOn("base-mainnet"))).toBe("1 token 0x1234\u20265678 on Base");
    expect(stakeText(potOn("unlisted-network"))).toBe("1 token 0x1234\u20265678 on unlisted-network");
  });
});
