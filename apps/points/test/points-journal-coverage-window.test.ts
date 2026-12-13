import { Schema } from "effect";
import { expect, it } from "vitest";
import { Coverage } from "../src/kernels/records/records.schema.ts";

const coverageOf = (from: string, to: string) => ({
  repository: "SlopDotCash/slopdotcash",
  from,
  to,
  digest: "a".repeat(64),
});

it('reads journal coverage over a forwards window (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(Coverage)(coverageOf("2026-12-01T00:00:00.000Z", "2026-12-02T00:00:00.000Z"))).toBe(true);
});

it('refuses journal coverage whose window does not run forwards (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(Coverage)(coverageOf("2026-12-02T00:00:00.000Z", "2026-12-01T00:00:00.000Z"))).toBe(false);
  expect(Schema.is(Coverage)(coverageOf("2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"))).toBe(false);
});
