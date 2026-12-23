// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { assetSymbol } from "../src/kernels/assetText.ts";
describe("asset kind recorded padded", () => {
  it("still reads as its ticker", () => {
    expect(assetSymbol({ kind: " Token ", symbol: "CREDIT" } as never)).toBe("$CREDIT");
    expect(assetSymbol({ kind: "NATIVE", symbol: "ETH" } as never)).toBe("ETH");
    expect(assetSymbol({ kind: "\tStablecoin\n", symbol: "USDC" } as never)).toBe("USDC");
    expect(assetSymbol({ kind: "token", symbol: "$CREDIT" })).toBe("$CREDIT");
  });
  it("still reads an empty symbol as no ticker", () => {
    expect(assetSymbol({ kind: " Token ", symbol: "" } as never)).toBeUndefined();
    expect(assetSymbol({ kind: " Token ", symbol: "$$" } as never)).toBeUndefined();
  });
});
