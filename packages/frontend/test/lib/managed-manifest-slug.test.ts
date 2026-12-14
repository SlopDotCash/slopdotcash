// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };

it("reads a managed manifest whose slug is a project id", () => {
  for (const v of ["a", "p1", "slop-cash-2", "a".repeat(43)]) expect(Result.isSuccess(decode({ ...base, slug: v }))).toBe(true);
});
it("refuses a managed manifest whose slug is not a project id", () => {
  for (const v of ["", "-a", "a-", "A", "a_b", "a/b", "a b", "a".repeat(44)]) expect(Result.isSuccess(decode({ ...base, slug: v }))).toBe(false);
});
