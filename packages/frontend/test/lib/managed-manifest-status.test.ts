// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifestOf = (status: unknown) => ({ id: "p1", slug: "p1", name: "P1", status, headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } });

it("reads a managed manifest naming a project status", () => {
  for (const status of ["active", "paused"]) {
    expect(Result.isSuccess(decode(manifestOf(status)))).toBe(true);
  }
});

it("refuses a managed manifest whose status is not a project status", () => {
  for (const status of ["", "Active", "PAUSED", " active", "paused ", "retired", "closed", "draft"]) {
    expect(Result.isSuccess(decode(manifestOf(status)))).toBe(false);
  }
});
