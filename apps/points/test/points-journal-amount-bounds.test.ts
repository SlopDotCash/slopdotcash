// spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision"
import { Schema } from "effect";
import { expect, test } from "vitest";
import { revisionText } from "../src/kernels/records/canonical.ts";
import { PointRevision } from "../src/kernels/records/records.schema.ts";

const decode = Schema.decodeUnknownSync(PointRevision);
const digest = "0".repeat(64);
const at = "2026-12-01T00:00:00.000Z";

function revision(amount: number, extra: Record<string, unknown> = {}) {
  return {
    id: digest,
    previous: null,
    recordedAt: at,
    sourceDigest: digest,
    sourceRule: "slop-score-v2",
    award: {
      key: digest,
      actor: { id: "04:User42", login: "alice" },
      projectId: "eliza",
      category: "merged-pull-request",
      amount,
      occurredAt: at,
      sourceId: "PR_1",
      sourceUrl: "https://github.com/elizaos/eliza/pull/1",
      workUnitId: "wu_1",
      provisional: false,
    },
    ...extra,
  };
}

test("journal amounts stay within the range the canonical writer represents exactly", () => {
  // 1234567890123456800 is an integer, but digits() in canonical.ts writes it
  // as 1234567890123456808, so the journal bytes no longer name the amount
  // that was read and no longer match the legacy JSON.stringify bytes.
  expect(decode(revision(30)).award.amount).toBe(30);
  expect(decode(revision(9007199254740991)).award.amount).toBe(9007199254740991);
  expect(decode(revision(-9007199254740991)).award.amount).toBe(-9007199254740991);
  expect(() => decode(revision(1234567890123456800))).toThrow();
  expect(() => decode(revision(-1234567890123456800))).toThrow();
  expect(() => decode(revision(30, {
    decision: { sourceId: "04:User42", effectiveAt: at, reason: "sized", delta: 1234567890123456800 },
  }))).toThrow();
  expect(() => decode(revision(-30, {
    penalty: { category: "spam", debit: 1234567890123456800, reversedAt: null, reversal: null },
  }))).toThrow();
  const largest = decode(revision(9007199254740991));
  expect(revisionText(largest)).toContain('"amount":9007199254740991');
});
