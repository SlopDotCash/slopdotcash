// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };
const manifestOf = (status: unknown) => ({ ...base, status });

it("reads a managed manifest whose status is active or paused", () => {
  for (const status of ["active", "paused"]) expect(Result.isSuccess(decode(manifestOf(status)))).toBe(true);
  expect(Result.isSuccess(decode(base))).toBe(true);
});

it("refuses a managed manifest whose status is neither active nor paused", () => {
  for (const status of ["", "ACTIVE", "retired", "pending", "active "]) expect(Result.isSuccess(decode(manifestOf(status)))).toBe(false);
});
