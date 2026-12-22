// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { parseBaseUnits, parseDecimalAmount, parseNativeCostLimit } from "../src/kernels/amounts.ts";

describe("amount recording spelling", () => {
  it("names a padded amount the same as an ordinary one", () => {
    expect(parseBaseUnits(" 12345 ")).toBe(12345n);
    expect(parseNativeCostLimit(" 6789 ")).toBe(6789n);
    expect(parseDecimalAmount({ text: " 1.25 ", decimals: 6 })).toEqual({ kind: "Parsed", amount: 1250000n });
  });

  it("still names an ordinary amount as before", () => {
    expect(parseBaseUnits("12345")).toBe(12345n);
    expect(parseNativeCostLimit("6789")).toBe(6789n);
    expect(parseDecimalAmount({ text: "1.25", decimals: 6 })).toEqual({ kind: "Parsed", amount: 1250000n });
    expect(parseBaseUnits("not-an-amount")).toBeUndefined();
    expect(parseNativeCostLimit("0")).toBeUndefined();
    expect(parseDecimalAmount({ text: "not-an-amount", decimals: 6 })).toEqual({ kind: "Refused", reason: "NotDecimal" });
  });
});
