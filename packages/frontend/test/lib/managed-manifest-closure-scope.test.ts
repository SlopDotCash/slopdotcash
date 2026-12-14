// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };

const manifestOf = (closureScope: unknown) => ({ ...base, slopbot: { closureScope } });

it("reads a managed manifest whose closure scope is a published scope", () => {
  for (const closureScope of ["slop_only", "all_prs"]) expect(Result.isSuccess(decode(manifestOf(closureScope)))).toBe(true);
  expect(Result.isSuccess(decode(base))).toBe(true);
});

it("refuses a managed manifest whose closure scope is not a published scope", () => {
  for (const closureScope of ["", "SLOP_ONLY", "all", "none", "slop-only"]) expect(Result.isSuccess(decode(manifestOf(closureScope)))).toBe(false);
});
