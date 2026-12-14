// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [] };
const manifestOf = (fundingState: unknown) => ({ ...base, reward: { kind: "monthly-pool", fundingState } });

it("reads a managed manifest whose funding state is a published funding state", () => {
  for (const fundingState of ["pledged", "committed", "external-opportunity"]) expect(Result.isSuccess(decode(manifestOf(fundingState)))).toBe(true);
  expect(Result.isSuccess(decode({ ...base, reward: { kind: "monthly-pool" } }))).toBe(true);
});

it("refuses a managed manifest whose funding state is not a published funding state", () => {
  for (const fundingState of ["", "COMMITTED", "funded", "pending", "committed "]) expect(Result.isSuccess(decode(manifestOf(fundingState)))).toBe(false);
});
