import { Schema } from "effect";
import { expect, it } from "vitest";
import { PointRevision } from "../src/kernels/records/records.schema.ts";

const digest = "a".repeat(64);
const revisionOf = (overrides: Record<string, unknown>) => ({
  id: digest,
  previous: null,
  recordedAt: "2026-12-02T00:00:00.000Z",
  sourceDigest: digest,
  sourceRule: "slop-score-v2",
  award: {
    key: digest,
    actor: { id: "1234", login: "octocat" },
    projectId: "eliza",
    category: "trace-doubling",
    amount: 30,
    occurredAt: "2026-12-01T00:00:00.000Z",
    sourceId: "PR_42",
    sourceUrl: "https://github.com/elizaOS/eliza/pull/42",
    workUnitId: "wu_42",
    provisional: false,
  },
  ...overrides,
});
const decision = { sourceId: "PR_42", effectiveAt: "2026-12-01T00:00:00.000Z", reason: "reviewed", delta: 30 };

it("reads a trace-doubling revision from December with no decision (spec/points/journal.md, \"A qualifying trace doubles its author's own share of a credited unit once, from December 2026\")", () => {
  expect(Schema.is(PointRevision)(revisionOf({}))).toBe(true);
});

it("refuses a trace-doubling revision carrying a decision or occurring before December (spec/points/journal.md, \"A qualifying trace doubles its author's own share of a credited unit once, from December 2026\")", () => {
  expect(Schema.is(PointRevision)(revisionOf({ decision }))).toBe(false);
  const november = revisionOf({});
  expect(Schema.is(PointRevision)({ ...november, award: { ...november.award, occurredAt: "2026-11-30T23:59:59.999Z" } })).toBe(false);
});
