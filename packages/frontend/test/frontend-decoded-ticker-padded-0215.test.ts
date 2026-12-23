// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { assetSymbol, decodedTicker } from "../src/kernels/assetText.ts";
describe("ticker symbol recorded padded", () => {
  it("still decodes as its ticker", () => {
    expect(decodedTicker(" $SLOP ")).toEqual(decodedTicker("$SLOP"));
    expect(decodedTicker(" $SLOP ").leadingDollars).toBe(1);
    expect(decodedTicker("\tETH\n")).toEqual(decodedTicker("ETH"));
    expect(assetSymbol({ kind: "token", symbol: " $SLOP " })).toBe(assetSymbol({ kind: "token", symbol: "$SLOP" }));
  });
  it("still decodes a blank symbol to no ticker body", () => {
    expect(decodedTicker("   ")).toEqual({ canonicalSymbol: "", leadingDollars: 0, body: [] });
    expect(decodedTicker(" $$ ")).toEqual(decodedTicker("$$"));
  });
});
