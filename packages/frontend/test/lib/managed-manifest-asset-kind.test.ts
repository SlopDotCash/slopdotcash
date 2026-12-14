// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };

const assetOf = (kind: unknown) => ({ ...base, rewardAsset: { network: "base", kind, address: "0x0000000000000000000000000000000000000000", symbol: "ETH", decimals: 18 } });

it("reads a managed manifest whose reward asset kind is a published kind", () => {
  for (const kind of ["native", "stablecoin", "token"]) expect(Result.isSuccess(decode(assetOf(kind)))).toBe(true);
  expect(Result.isSuccess(decode(base))).toBe(true);
});

it("refuses a managed manifest whose reward asset kind is not a published kind", () => {
  for (const kind of ["", "NATIVE", "coin", "erc20", "token "]) expect(Result.isSuccess(decode(assetOf(kind)))).toBe(false);
});
