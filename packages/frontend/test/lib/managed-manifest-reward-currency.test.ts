// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifestOf = (currency: unknown) => ({ id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool", currency } });

it("reads a managed manifest whose reward names a currency symbol or none", () => {
  for (const currency of ["USDC", "USDG", "ETH", "SOL", null]) {
    expect(Result.isSuccess(decode(manifestOf(currency)))).toBe(true);
  }
});

it("refuses a managed manifest whose reward currency is not a symbol", () => {
  for (const currency of ["", "US DC", " USDC", "USDC ", "USDC!", "US/DC", "ABCDEFGHIJKLMNOPQ"]) {
    expect(Result.isSuccess(decode(manifestOf(currency)))).toBe(false);
  }
});
