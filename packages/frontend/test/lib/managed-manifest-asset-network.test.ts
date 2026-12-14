// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifestOf = (network: unknown) => ({ id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" }, rewardAsset: { network, kind: "stablecoin", address: "0x0", symbol: "USDC", decimals: 6 } });

it("reads a managed manifest whose reward asset names a settlement network", () => {
  for (const network of ["base", "ethereum", "robinhood", "solana"]) {
    expect(Result.isSuccess(decode(manifestOf(network)))).toBe(true);
  }
});

it("refuses a managed manifest whose reward asset network is not a settlement network", () => {
  for (const network of ["", "Base", "BASE", " base", "base ", "bitcoin", "base-mainnet", "mainnet"]) {
    expect(Result.isSuccess(decode(manifestOf(network)))).toBe(false);
  }
});
