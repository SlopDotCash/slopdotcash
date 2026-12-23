// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { formatRewardMinor } from "../src/kernels/assetText.ts";
const rewardOf = (kind: string, symbol: string) =>
  formatRewardMinor(1_500_000n, { kind, symbol, decimals: 6 } as unknown as Parameters<typeof formatRewardMinor>[1]);
describe("reward minor recording spelling", () => {
  it("reads a padded reward asset the same as an ordinary one", () => {
    expect(rewardOf(" Stable Coin ", " USDC ")).toBe("$1.5");
    expect(rewardOf(" Token ", " TOON ")).toBe("1.5 $TOON");
    expect(rewardOf("NATIVE", " ETH ")).toBe("1.5 ETH");
    expect(rewardOf("mystery", "TOON")).toBe("1.5");
  });
  it("still reads an ordinary reward asset as before", () => {
    expect(rewardOf("stablecoin", "USDC")).toBe("$1.5");
    expect(rewardOf("token", "TOON")).toBe("1.5 $TOON");
    expect(rewardOf("native", "ETH")).toBe("1.5 ETH");
    expect(rewardOf("token", "")).toBe("1.5");
    expect(formatRewardMinor(1_500_000n)).toBe("$1.5");
  });
});
