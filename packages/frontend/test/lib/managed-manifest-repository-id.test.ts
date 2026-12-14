// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, reward: { kind: "monthly-pool" } };
const withRepo = (v: string) => ({ ...base, repositories: [{ id: v }] });

it("reads a managed manifest whose listed repository id is an owner/name path", () => {
  for (const v of ["a/b", "SlopDotCash/slopdotcash", "o-w_n.e/r_e.p-o", `${"a".repeat(100)}/${"b".repeat(100)}`]) expect(Result.isSuccess(decode(withRepo(v)))).toBe(true);
});
it("refuses a managed manifest whose listed repository id is not an owner/name path", () => {
  for (const v of ["", "noslash", "/repo", "owner/", "a/b/c", "../repo", "owner/..", "owner/.", "a b/c", "a/b c", `${"a".repeat(101)}/${"b".repeat(101)}`]) expect(Result.isSuccess(decode(withRepo(v)))).toBe(false);
});
