// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { formatRewardCapDisplay } from "../src/kernels/assetText.ts";

describe("reward cap display unit swap", () => {
  it("swaps only the unit of an amount-and-unit display", () => {
    expect(formatRewardCapDisplay("1,000.5 CREDIT", { kind: "token", symbol: "CREDIT" })).toBe("1,000.5 $CREDIT");
    expect(formatRewardCapDisplay("0 TOKEN", { kind: "token", symbol: "CREDIT" })).toBe("0 $CREDIT");
  });

  it("keeps a display with extra words as written", () => {
    expect(formatRewardCapDisplay("$0 platform pool", { kind: "token", symbol: "CREDIT" })).toBe("$0 platform pool");
    expect(formatRewardCapDisplay("1,000 CREDIT monthly", { kind: "token", symbol: "CREDIT" })).toBe("1,000 CREDIT monthly");
    expect(formatRewardCapDisplay("$250", { kind: "token", symbol: "CREDIT" })).toBe("$250");
  });
});
