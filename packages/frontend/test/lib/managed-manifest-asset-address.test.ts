// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifestOf = (address: unknown) => ({ id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" }, rewardAsset: { network: "base", kind: "stablecoin", address, symbol: "USDC", decimals: 6 } });

it("reads a managed manifest whose reward asset address is canonical", () => {
  for (const address of ["0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", "0x0000000000000000000000000000000000000000", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "11111111111111111111111111111111"]) {
    expect(Result.isSuccess(decode(manifestOf(address)))).toBe(true);
  }
});

it("refuses a managed manifest whose reward asset address is not canonical", () => {
  for (const address of ["", "0x123", "0x833589FCD6EDB6E08F4C7C32D4F71B54BDA02913", "833589fcd6edb6e08f4c7c32d4f71b54bda02913", "not an address", "0OIl1111111111111111111111111111", " 0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"]) {
    expect(Result.isSuccess(decode(manifestOf(address)))).toBe(false);
  }
});
