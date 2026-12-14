// spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifestOf = (countsFrom: unknown) => ({ id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [{ id: "octo-org/engine", countsFrom }], reward: { kind: "monthly-pool" } });

it("reads a managed manifest whose repository counts from a UTC month start", () => {
  for (const countsFrom of ["2026-10-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z"]) {
    expect(Result.isSuccess(decode(manifestOf(countsFrom)))).toBe(true);
  }
});

it("refuses a managed manifest whose repository does not count from a UTC month start", () => {
  for (const countsFrom of ["", "2026-10-01", "2026-10-02T00:00:00.000Z", "2026-13-01T00:00:00.000Z", "2026-00-01T00:00:00.000Z", "2026-10-01T00:00:01.000Z", " 2026-10-01T00:00:00.000Z", "2026-1-01T00:00:00.000Z"]) {
    expect(Result.isSuccess(decode(manifestOf(countsFrom)))).toBe(false);
  }
});
