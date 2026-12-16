import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AdminAsset } from "../../src/screens/admin/projects.ts";

const decode = Schema.decodeUnknownResult(AdminAsset);
const asset = (network: string, symbol: string) => ({
  network, kind: "stablecoin", address: "0x0000000000000000000000000000000000000001", symbol, decimals: 6,
});
const bad = ["", " ", " named", "named "];

it("reads an admin asset naming its network and symbol", () => {
  expect(Result.isSuccess(decode(asset("base", "USDC")))).toBe(true);
});
it("refuses an admin asset with an unnamed or padded network or symbol", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(asset(value, "USDC")))).toBe(false);
    expect(Result.isSuccess(decode(asset("base", value)))).toBe(false);
  }
});
