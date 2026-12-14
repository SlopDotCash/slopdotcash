// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifestOf = (closureScope: unknown) => ({ id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", slopbot: { closureScope }, links: {}, repositories: [], reward: { kind: "monthly-pool" } });

it("reads a managed manifest naming a closure scope", () => {
  for (const closureScope of ["slop_only", "all_prs"]) {
    expect(Result.isSuccess(decode(manifestOf(closureScope)))).toBe(true);
  }
});

it("refuses a managed manifest whose closure scope is not a closure scope", () => {
  for (const closureScope of ["", "Slop_Only", "ALL_PRS", " slop_only", "all_prs ", "all", "slop-only", "none"]) {
    expect(Result.isSuccess(decode(manifestOf(closureScope)))).toBe(false);
  }
});
