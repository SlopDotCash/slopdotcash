// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { assert, describe, it } from "@effect/vitest";
import { parseDecimalAmount } from "../src/kernels/amounts.ts";

describe("parseDecimalAmount trailing fraction zeros", () => {
  it("a typed amount whose extra fraction digits are only zeros fits its minor units", () => {
    assert.deepStrictEqual(parseDecimalAmount({ text: "10.5000000", decimals: 6 }), { kind: "Parsed", amount: 10500000n });
    assert.deepStrictEqual(parseDecimalAmount({ text: "1.100", decimals: 2 }), { kind: "Parsed", amount: 110n });
    assert.deepStrictEqual(parseDecimalAmount({ text: "1.000", decimals: 0 }), { kind: "Parsed", amount: 1n });
  });

  it("a non-zero digit past the asset decimals is still refused", () => {
    assert.deepStrictEqual(parseDecimalAmount({ text: "1.101", decimals: 2 }), { kind: "Refused", reason: "TooManyDecimals" });
    assert.deepStrictEqual(parseDecimalAmount({ text: "0.000", decimals: 2 }), { kind: "Refused", reason: "OutOfRange" });
  });
});
