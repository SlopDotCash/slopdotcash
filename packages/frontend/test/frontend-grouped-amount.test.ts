// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { parseDecimalAmount } from "@repo/settlement/kernels/amounts";
import { describe, expect, it } from "vitest";

describe("typed decimal amount", () => {
  it("reads the grouped form amounts are displayed in, and leading zeros", () => {
    expect(parseDecimalAmount({ text: "1,000", decimals: 6 })).toEqual({ kind: "Parsed", amount: 1000000000n });
    expect(parseDecimalAmount({ text: "1,000,000.25", decimals: 6 })).toEqual({ kind: "Parsed", amount: 1000000250000n });
    expect(parseDecimalAmount({ text: "01,000", decimals: 6 })).toEqual({ kind: "Parsed", amount: 1000000000n });
    expect(parseDecimalAmount({ text: "007.5", decimals: 6 })).toEqual({ kind: "Parsed", amount: 7500000n });
    expect(parseDecimalAmount({ text: "00.50", decimals: 6 })).toEqual({ kind: "Parsed", amount: 500000n });
    expect(parseDecimalAmount({ text: "1000", decimals: 6 })).toEqual({ kind: "Parsed", amount: 1000000000n });
  });

  it("still refuses malformed grouping and excess fraction digits", () => {
    for (const text of ["12,5", "12,34", ",1000", "1000,", "1.2,3", "1,00", "1,0000", "1234,567", ".5", "5."]) {
      expect(parseDecimalAmount({ text, decimals: 6 })).toEqual({ kind: "Refused", reason: "NotDecimal" });
    }
    expect(parseDecimalAmount({ text: "1,000.5000000", decimals: 6 })).toEqual({ kind: "Refused", reason: "TooManyDecimals" });
    expect(parseDecimalAmount({ text: "0,000", decimals: 6 })).toEqual({ kind: "Refused", reason: "OutOfRange" });
  });
});
