// spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision"
import { expect, it } from "vitest";
import { revisionFault } from "../src/kernels/records/chain.ts";

const generatedAt = "2026-12-15T00:00:00.000Z";

function revision(category: string, provisional: boolean) {
  return {
    id: "a".repeat(64),
    previous: null,
    recordedAt: "2026-12-10T00:00:00.000Z",
    sourceRule: "slop-score-v2",
    award: {
      actor: { id: "U_1" },
      projectId: "slop",
      category,
      amount: 30,
      occurredAt: "2026-12-01T00:00:00.000Z",
      sourceId: "PR_1",
      sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/1",
      workUnitId: "wu_1",
      provisional,
    },
  };
}

it('refuses a provisional award that is neither merged work nor a review (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  for (const category of ["evidence", "evaluated-contribution", "resolved-issue", "material-test-change"]) {
    expect(revisionFault(revision(category, true), null, generatedAt)).toBe("provisional");
    expect(revisionFault(revision(category, false), null, generatedAt)).toBe("");
  }
  expect(revisionFault(revision("merged-pull-request", true), null, generatedAt)).toBe("");
  expect(revisionFault(revision("substantive-review", true), null, generatedAt)).toBe("");
});
