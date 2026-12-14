// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifestOf = (fundingState: unknown) => ({ id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool", fundingState } });

it("reads a managed manifest whose reward names a funding state", () => {
  for (const fundingState of ["pledged", "committed"]) {
    expect(Result.isSuccess(decode(manifestOf(fundingState)))).toBe(true);
  }
});

it("refuses a managed manifest whose reward funding state is not a funding state", () => {
  for (const fundingState of ["", "Pledged", "COMMITTED", " pledged", "committed ", "funded", "pending", "paid"]) {
    expect(Result.isSuccess(decode(manifestOf(fundingState)))).toBe(false);
  }
});
