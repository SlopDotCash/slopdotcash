// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifestOf = (kind: unknown) => ({ id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind } });

it("reads a managed manifest whose reward names a published kind", () => {
  for (const kind of ["monthly-pool", "external-prize-share"]) {
    expect(Result.isSuccess(decode(manifestOf(kind)))).toBe(true);
  }
});

it("refuses a managed manifest whose reward kind is not published", () => {
  for (const kind of ["", "monthly_pool", "Monthly-Pool", "monthly-pool ", "external-prize", "points-only", "security-bounty", "prize"]) {
    expect(Result.isSuccess(decode(manifestOf(kind)))).toBe(false);
  }
});
