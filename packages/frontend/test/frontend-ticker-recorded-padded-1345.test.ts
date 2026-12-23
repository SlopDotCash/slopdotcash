// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { assetSymbol } from "../src/kernels/assetText.ts";
const symbolOf = (kind: string, symbol: string) =>
  assetSymbol({ kind, symbol } as unknown as Parameters<typeof assetSymbol>[0]);
describe("ticker recording spelling", () => {
  it("reads a padded ticker the same as an ordinary one", () => {
    expect(symbolOf(" Token ", " CREDIT ")).toBe("$CREDIT");
    expect(symbolOf("TOKEN", " $CREDIT ")).toBe("$CREDIT");
    expect(symbolOf(" Native ", " ETH ")).toBe("ETH");
    expect(symbolOf(" Stable Coin ", " USDC ")).toBe("USDC");
    expect(symbolOf("token", "   ")).toBeUndefined();
    expect(symbolOf("mystery", "CREDIT")).toBeUndefined();
  });
  it("still reads an ordinary ticker as before", () => {
    expect(symbolOf("token", "CREDIT")).toBe("$CREDIT");
    expect(symbolOf("token", "$$EPYH")).toBe("$EPYH");
    expect(symbolOf("native", "$SOL")).toBe("SOL");
    expect(symbolOf("stablecoin", "$USDG")).toBe("USDG");
    expect(symbolOf("token", "")).toBeUndefined();
  });
});
