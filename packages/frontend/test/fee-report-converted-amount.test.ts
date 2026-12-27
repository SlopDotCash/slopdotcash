import { describe, expect, it } from "vitest";
import { convertedAmount } from "../src/screens/admin/feeReport.ts";
import { rewardNetwork } from "../src/screens/setup/fields/rewardAsset.ts";

const stablecoin = rewardNetwork("base")?.stablecoin;

describe("convertedAmount with a non-canonical amount", () => {
  it("formats a canonical amount in the reviewed stablecoin", () => {
    expect(stablecoin).toBeDefined();
    const shown = convertedAmount("base", stablecoin?.address ?? "", "1500000");
    expect(shown.endsWith(` ${stablecoin?.symbol}`)).toBe(true);
    expect(shown).not.toContain("base units");
  });

  it.each(["1.5", "abc", "", "007", "+5", " 5", "0x10", "-5"])(
    "falls back to base units instead of throwing or reinterpreting %j",
    (amount) => {
      expect(convertedAmount("base", stablecoin?.address ?? "", amount)).toBe(
        `${amount} base units of token ${stablecoin?.address}`,
      );
    },
  );
});
