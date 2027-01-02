// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { formatRewardCapDisplay } from "../src/kernels/assetText.ts";

const slop = { kind: "token", symbol: "SLOP" } as const;

describe("monthly cap display", () => {
  it("replaces a stored unit with the token ticker as before", () => {
    expect(formatRewardCapDisplay("100 USDC", slop)).toBe("100 $SLOP");
  });

  it("names the token for a bare amount", () => {
    expect(formatRewardCapDisplay("100", slop)).toBe("100 $SLOP");
    expect(formatRewardCapDisplay("$1,000.50", slop)).toBe("1,000.50 $SLOP");
  });

  it("leaves a display that is not an amount alone", () => {
    expect(formatRewardCapDisplay("Points", slop)).toBe("Points");
  });
});
