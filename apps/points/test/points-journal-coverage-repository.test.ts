import { Schema } from "effect";
import { expect, it } from "vitest";
import { Coverage } from "../src/kernels/records/records.schema.ts";

const coverageOf = (repository: string) => ({
  repository,
  from: "2026-12-01T00:00:00.000Z",
  to: "2026-12-02T00:00:00.000Z",
  digest: "a".repeat(64),
});

it('reads journal coverage naming an owner/repository path (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  for (const repository of ["SlopDotCash/slopdotcash", "a-b/c.d_e-f", "a/.github", `${"a".repeat(39)}/b`, `a/${"b".repeat(100)}`]) {
    expect(Schema.is(Coverage)(coverageOf(repository))).toBe(true);
  }
});

it('refuses journal coverage whose repository names no owner/repository path (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  for (const repository of ["../..", "./.", "-/-", "a/..", "a/.", "-a/b", "a-/b", "a--b/c", `${"a".repeat(40)}/b`, `a/${"b".repeat(101)}`]) {
    expect(Schema.is(Coverage)(coverageOf(repository))).toBe(false);
  }
});
