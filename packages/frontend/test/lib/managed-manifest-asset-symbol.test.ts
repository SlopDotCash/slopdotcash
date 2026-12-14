// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };
const manifestOf = (symbol: unknown) => ({ ...base, rewardAsset: { network: "base", kind: "stablecoin", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol, decimals: 6 } });

it("reads a managed manifest whose reward asset symbol is a short ticker", () => {
  for (const symbol of ["ETH", "USDC", "SOL", "A".repeat(16)]) expect(Result.isSuccess(decode(manifestOf(symbol)))).toBe(true);
});

it("refuses a managed manifest whose reward asset symbol is not a short ticker", () => {
  for (const symbol of ["", "A".repeat(17), "US DC", "US/DC", "USDC!", " USDC"]) expect(Result.isSuccess(decode(manifestOf(symbol)))).toBe(false);
});
