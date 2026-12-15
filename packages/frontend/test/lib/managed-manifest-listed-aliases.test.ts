// spec/backend/projects.md, repository aliases
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, reward: { kind: "monthly-pool" } };
const withAliases = (aliases: ReadonlyArray<string>) => ({ ...base, repositories: [{ id: "owner/repo", aliases }] });

it("reads a managed manifest whose listed repository aliases are owner/name paths", () => {
  expect(Result.isSuccess(decode(withAliases([])))).toBe(true);
  expect(Result.isSuccess(decode(withAliases(["old-owner/old-repo"])))).toBe(true);
  expect(Result.isSuccess(decode(withAliases(Array.from({ length: 10 }, (_, i) => `owner/repo${i}`))))).toBe(true);
  expect(Result.isSuccess(decode({ ...base, repositories: [{ id: "owner/repo" }] }))).toBe(true);
});

it("refuses a managed manifest whose listed repository aliases are not owner/name paths", () => {
  expect(Result.isSuccess(decode(withAliases(Array.from({ length: 11 }, (_, i) => `owner/repo${i}`))))).toBe(false);
  for (const alias of ["noslash", "../repo", "owner/..", "", "owner/repo/extra"]) expect(Result.isSuccess(decode(withAliases([alias])))).toBe(false);
});
