// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };
const asset = { kind: "native", address: "0x0000000000000000000000000000000000000000", symbol: "ETH", decimals: 18 };

it("reads a managed manifest whose reward asset network is a published network", () => {
  for (const network of ["base", "ethereum", "robinhood", "solana"]) expect(Result.isSuccess(decode({ ...base, rewardAsset: { ...asset, network } }))).toBe(true);
});

it("refuses a managed manifest whose reward asset network is not a published network", () => {
  for (const network of ["", "BASE", "bitcoin", "polygon", "base "]) expect(Result.isSuccess(decode({ ...base, rewardAsset: { ...asset, network } }))).toBe(false);
});
