// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { tickerText } from "../src/kernels/assetText.ts";

describe("tickerText", () => {
  it("renders the dollar prefix the view carries", () => {
    expect(tickerText({ available: true, prefixDollars: 1, body: ["S", "L", "O", "P"] })).toBe("$SLOP");
    expect(tickerText({ available: true, prefixDollars: 0, body: ["E", "T", "H"] })).toBe("ETH");
    expect(tickerText({ available: false, prefixDollars: 1, body: ["S"] })).toBeUndefined();
  });

  it("does not throw on a prefix count that cannot render", () => {
    expect(tickerText({ available: true, prefixDollars: -1, body: ["S"] })).toBeUndefined();
    expect(tickerText({ available: true, prefixDollars: 1.5, body: ["S"] })).toBeUndefined();
    expect(tickerText({ available: true, prefixDollars: Number.NaN, body: ["S"] })).toBeUndefined();
    expect(tickerText({ available: true, prefixDollars: Number.POSITIVE_INFINITY, body: ["S"] })).toBeUndefined();
    expect(tickerText({ available: true, prefixDollars: 2 ** 31, body: ["S"] })).toBeUndefined();
    expect(tickerText({ available: true, prefixDollars: Number.MAX_SAFE_INTEGER, body: ["S"] })).toBeUndefined();
  });
});
