// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };
const manifestOf = (decimals: unknown) => ({ ...base, rewardAsset: { network: "base", kind: "stablecoin", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC", decimals } });

it("reads a managed manifest whose reward asset decimals are a whole number from 0 to 36", () => {
  for (const decimals of [0, 6, 9, 18, 36]) expect(Result.isSuccess(decode(manifestOf(decimals)))).toBe(true);
});

it("refuses a managed manifest whose reward asset decimals are outside 0 to 36 or fractional", () => {
  for (const decimals of [-1, 37, 6.5, Number.NaN, Number.POSITIVE_INFINITY, "6"]) expect(Result.isSuccess(decode(manifestOf(decimals)))).toBe(false);
});
