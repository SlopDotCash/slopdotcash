import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ProgramAmount } from "../../src/screens/security/program/terms.schema.ts";

const decode = Schema.decodeUnknownResult(ProgramAmount);
const amount = (currency: string, grossMinor: string) => ({
  currency, decimals: 6, grossMinor, network: "base",
});
const bad = ["", " ", " named", "named "];

it("reads a program amount naming its currency and gross minor units", () => {
  expect(Result.isSuccess(decode(amount("USD", "1000000")))).toBe(true);
});
it("refuses a program amount naming no currency or gross minor units, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(amount(value, "1000000")))).toBe(false);
    expect(Result.isSuccess(decode(amount("USD", value)))).toBe(false);
  }
});
