// spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, reward: { kind: "monthly-pool" } };
const withRepo = (v: string) => ({ ...base, repositories: [{ id: "a/b", countsFrom: v }] });

it("reads a managed manifest whose listed repository counts from a UTC month start", () => {
  for (const v of ["2026-01-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z", "1999-06-01T00:00:00.000Z"]) expect(Result.isSuccess(decode(withRepo(v)))).toBe(true);
});
it("refuses a managed manifest whose listed repository counts from anything else", () => {
  for (const v of ["", "2026-13-01T00:00:00.000Z", "2026-00-01T00:00:00.000Z", "2026-01-02T00:00:00.000Z", "2026-01-01T00:00:00Z", "2026-01-01", "2026-1-01T00:00:00.000Z", "2026-01-01T01:00:00.000Z"]) expect(Result.isSuccess(decode(withRepo(v)))).toBe(false);
});
