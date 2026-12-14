// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifestOf = (chain: unknown) => ({ id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool", chain } });

it("reads a managed manifest whose reward names a settlement chain", () => {
  for (const chain of ["base", "ethereum", "robinhood", "solana", null]) {
    expect(Result.isSuccess(decode(manifestOf(chain)))).toBe(true);
  }
  const absent = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "external-prize-share" } };
  expect(Result.isSuccess(decode(absent))).toBe(true);
});

it("refuses a managed manifest whose reward chain is not a settlement chain", () => {
  for (const chain of ["", "Base", "BASE", " base", "base ", "bitcoin", "base-mainnet", "solana-mainnet", "mainnet"]) {
    expect(Result.isSuccess(decode(manifestOf(chain)))).toBe(false);
  }
});
