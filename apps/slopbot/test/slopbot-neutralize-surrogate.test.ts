// spec/slopbot/review.md, "Each item carries one Slopbot review comment, found again only through the App's own actor, and echoed text is neutralized"
import { describe, expect, it } from "vitest";
import { feeWays } from "../src/fee/comments.ts";
import { echoLimit, isNeutral, neutralize } from "../src/publish/text.ts";

describe("neutralized echoed text cut to the echo limit", () => {
  it("drops a character the cut would split instead of leaving a lone surrogate", () => {
    const echoed = neutralize(`${"a".repeat(echoLimit - 1)}\u{1f600}${"b".repeat(10)}`);
    expect(echoed).toBe("a".repeat(echoLimit - 1));
    expect(echoed.isWellFormed()).toBe(true);
    expect(isNeutral(echoed)).toBe(true);
  });

  it("keeps a character that ends exactly at the echo limit", () => {
    const echoed = neutralize(`${"a".repeat(echoLimit - 2)}\u{1f600}${"b".repeat(10)}`);
    expect(echoed).toBe(`${"a".repeat(echoLimit - 2)}\u{1f600}`);
    expect(echoed.length).toBe(echoLimit);
    expect(echoed.isWellFormed()).toBe(true);
  });

  it("still neutralizes mentions in short echoed text with astral characters", () => {
    expect(neutralize("hi @slop \u{1f600}")).toBe("hi @\u200bslop \u{1f600}");
  });
});

describe('fee way network names (spec/slopbot/submissionFeeGate.md, "Only a live fee with a published contract asks, and only a new outside pull request of a project with the setting on")', () => {
  it("does not read a network name off Object.prototype", () => {
    const contract = `0x${"a".repeat(40)}`;
    const option = { chainId: null, contract, token: contract, symbol: "USDC", decimals: 6, amount: "1000000", keptTo: contract };
    expect(feeWays([{ ...option, network: "toString" }])[0]?.networkName).toBe("toString");
    expect(feeWays([{ ...option, network: "base-mainnet" }])[0]?.networkName).toBe("Base");
  });
});
