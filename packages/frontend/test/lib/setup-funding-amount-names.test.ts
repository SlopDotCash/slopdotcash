import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { SetupFunding } from "../../src/screens/setup/status/funding.schema.ts";

const decode = Schema.decodeUnknownResult(SetupFunding);
const monthly = (monthlyAmountMinor: string) => ({ mode: "monthly", network: "base", symbol: "USDC", monthlyAmountMinor, decimals: 6 });
const bounty = (awardAmountMinor: string) => ({ mode: "bounty", symbol: "USDC", awardAmountMinor, decimals: 6, state: "open" });
const bad = ["", " ", " named", "named "];

it("reads setup funding naming its amount", () => {
  expect(Result.isSuccess(decode(monthly("1000000")))).toBe(true);
  expect(Result.isSuccess(decode(bounty("5000000")))).toBe(true);
});
it("refuses setup funding naming no amount or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(monthly(value)))).toBe(false);
    expect(Result.isSuccess(decode(bounty(value)))).toBe(false);
  }
});
