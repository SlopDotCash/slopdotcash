import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { CaseTerms } from "../../src/screens/security/cases/case.schema.ts";

const decode = Schema.decodeUnknownResult(CaseTerms);
const terms = (currency: string, symbol: string) => ({
  currency, decimals: 6, asset: { kind: "stablecoin", symbol },
});
const bad = ["", " ", " named", "named "];

it("reads security case terms naming their currency and asset symbol", () => {
  expect(Result.isSuccess(decode(terms("USD", "USDC")))).toBe(true);
  expect(Result.isSuccess(decode({ currency: "USD", decimals: 6 }))).toBe(true);
  expect(Result.isSuccess(decode({ currency: "USD", decimals: 6, asset: null }))).toBe(true);
});
it("refuses security case terms naming no currency or asset symbol, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(terms(value, "USDC")))).toBe(false);
    expect(Result.isSuccess(decode(terms("USD", value)))).toBe(false);
  }
});
