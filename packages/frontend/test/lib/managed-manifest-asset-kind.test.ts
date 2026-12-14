// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifestOf = (kind: unknown) => ({ id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" }, rewardAsset: { network: "base", kind, address: "0x0", symbol: "USDC", decimals: 6 } });

it("reads a managed manifest whose reward asset names a published kind", () => {
  for (const kind of ["native", "stablecoin", "token"]) {
    expect(Result.isSuccess(decode(manifestOf(kind)))).toBe(true);
  }
});

it("refuses a managed manifest whose reward asset kind is not published", () => {
  for (const kind of ["", "Native", "NATIVE", " native", "stable-coin", "erc20", "coin", "prize"]) {
    expect(Result.isSuccess(decode(manifestOf(kind)))).toBe(false);
  }
});
