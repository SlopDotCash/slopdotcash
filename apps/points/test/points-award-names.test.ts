import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { Award } from "../src/kernels/records/records.schema.ts";

const decode = Schema.decodeUnknownResult(Award);
const award = (sourceId: string, workUnitId: string) => ({
  key: "a".repeat(64), actor: { id: "1234", login: "kathrinaa-irene" }, projectId: "slop",
  category: "merged-pull-request", amount: 1, occurredAt: "2026-12-16T00:00:00.000Z",
  sourceId, sourceUrl: "https://example.com/pr/1", workUnitId, provisional: false,
});
const bad = ["", " ", " named", "named "];

it("reads a points award naming its source and work unit", () => {
  expect(Result.isSuccess(decode(award("pr-1", "unit-1")))).toBe(true);
});
it("refuses a points award naming no source or work unit, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(award(value, "unit-1")))).toBe(false);
    expect(Result.isSuccess(decode(award("pr-1", value)))).toBe(false);
  }
});
