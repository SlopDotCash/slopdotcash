import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AdminAsset } from "../../src/screens/admin/projects.ts";

const decode = Schema.decodeUnknownResult(AdminAsset);
const asset = (patch: Record<string, unknown> = {}) => ({
  network: "base", kind: "stablecoin", address: "0x0000000000000000000000000000000000000001", symbol: "USDC", decimals: 6, ...patch,
});
const bad = ["", " ", " named", "named "];

it("reads an admin asset naming its address and verification time when present", () => {
  expect(Result.isSuccess(decode(asset({ verifiedAt: "2026-12-17" })))).toBe(true);
  expect(Result.isSuccess(decode(asset()))).toBe(true);
});
it("refuses an admin asset with an unnamed or padded address or verification time", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(asset({ address: value })))).toBe(false);
    expect(Result.isSuccess(decode(asset({ verifiedAt: value })))).toBe(false);
  }
});
