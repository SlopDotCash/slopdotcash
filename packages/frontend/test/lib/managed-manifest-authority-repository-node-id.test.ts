// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };
const manifestOf = (repositoryNodeId: unknown) => ({ ...base, authority: { repositoryId: "123", repositoryNodeId } });

it("reads a managed manifest whose authority repository node id is a GitHub node id", () => {
  for (const v of ["R_kgDOabc", "MDEwOlJlcG9zaXRvcnkx", "a=b-c_d", "a".repeat(100)]) expect(Result.isSuccess(decode(manifestOf(v)))).toBe(true);
});

it("refuses a managed manifest whose authority repository node id is not a GitHub node id", () => {
  for (const v of ["", "has space", "a/b", "a.b", "a+b", "a".repeat(101)]) expect(Result.isSuccess(decode(manifestOf(v)))).toBe(false);
});
