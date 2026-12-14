// spec/points/assessmentAudit.md, "A replay qualifies only an exact merged scope, and its private review is staged only on request after exact readback"
import { expect, test } from "vitest";
import { isArchivedOrdinarySummary } from "../src/corrections/reviewed/replay/archivedOrdinary.ts";

test('an archived ordinary source merged on an impossible date is not a source (spec/points/assessmentAudit.md, "A replay qualifies only an exact merged scope, and its private review is staged only on request after exact readback")', () => {
  const source = { id: "PR_1", number: 1, headSha: "a".repeat(40), mergedAt: "2026-10-15T00:00:00.000Z", acceptedSha: "b".repeat(40), winners: [{ key: "c".repeat(64), revisionId: "d".repeat(64) }] };
  const summary = { evidenceSha256: "e".repeat(64), sources: [source] };
  expect(isArchivedOrdinarySummary(summary)).toBe(true);
  expect(isArchivedOrdinarySummary({ ...summary, sources: [{ ...source, mergedAt: "2026-10-99T99:99:99.999Z" }] })).toBe(false);
  expect(isArchivedOrdinarySummary({ ...summary, sources: [{ ...source, mergedAt: "2026-10-31T24:00:00.000Z" }] })).toBe(false);
});
