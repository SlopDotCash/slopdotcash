// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifestOf = (symbol: unknown) => ({ id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" }, rewardAsset: { network: "base", kind: "stablecoin", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol, decimals: 6 } });

it("reads a managed manifest whose reward asset names a symbol", () => {
  for (const symbol of ["USDC", "USDG", "ETH", "SOL", "ABC-1"]) {
    expect(Result.isSuccess(decode(manifestOf(symbol)))).toBe(true);
  }
});

it("refuses a managed manifest whose reward asset symbol is not a symbol", () => {
  for (const symbol of ["", "US DC", " USDC", "USDC ", "USDC!", "US/DC", "ABCDEFGHIJKLMNOPQ"]) {
    expect(Result.isSuccess(decode(manifestOf(symbol)))).toBe(false);
  }
});
