// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { assetSymbol, decodedTicker, type AssetTicker } from "../src/kernels/assetText.ts";
const symbolOf = (kind: string, symbol: string) => assetSymbol({ kind, symbol } as AssetTicker);
describe("ticker recording spelling", () => {
  it("reads a padded ticker the same as an ordinary one", () => {
    expect(decodedTicker(" $SLOP ")).toEqual(decodedTicker("$SLOP"));
    expect(decodedTicker(" $SLOP ")).toEqual({ canonicalSymbol: "$SLOP", leadingDollars: 1, body: ["S", "L", "O", "P"] });
    expect(decodedTicker("  ETH  ")).toEqual(decodedTicker("ETH"));
    expect(symbolOf(" Token ", " $SLOP ")).toBe("$SLOP");
    expect(symbolOf(" Native ", " ETH ")).toBe("ETH");
    expect(symbolOf(" Stablecoin ", " USDC ")).toBe("USDC");
  });
  it("still reads an ordinary ticker as before", () => {
    expect(decodedTicker("$SLOP")).toEqual({ canonicalSymbol: "$SLOP", leadingDollars: 1, body: ["S", "L", "O", "P"] });
    expect(decodedTicker("ETH")).toEqual({ canonicalSymbol: "ETH", leadingDollars: 0, body: ["E", "T", "H"] });
    expect(symbolOf("token", "SLOP")).toBe("$SLOP");
    expect(symbolOf("native", "ETH")).toBe("ETH");
  });
});
