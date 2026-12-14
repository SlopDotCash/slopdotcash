// spec/points/journal.md, "Story: Preserve accepted work and correct unpaid attribution"
import { describe, expect, it } from "vitest";
import { countedAwards, reviewIdentityOf } from "../src/kernels/acceptedWork.ts";
import type { Revision } from "../src/kernels/records/canonical.ts";

function row(key: string, sourceUrl: string): Revision {
  return {
    id: key,
    previous: null,
    recordedAt: "2026-12-01T00:00:00.000Z",
    sourceDigest: "0".repeat(64),
    sourceRule: "slop-score-v2",
    award: {
      key,
      actor: { id: "actor-1", login: "alice" },
      projectId: "slopdotcash",
      category: "substantive-review",
      amount: 10,
      occurredAt: "2026-12-01T00:00:00.000Z",
      sourceId: key,
      sourceUrl,
      workUnitId: `wu-${key}`,
      provisional: false,
    },
  };
}

const identity = (url: string) => reviewIdentityOf(url, () => undefined);

describe("countedAwards", () => {
  it('counts one reviewed pull request once across owner and repository case (spec/points/journal.md, "Story: Preserve accepted work and correct unpaid attribution")', () => {
    const counted = countedAwards([
      row("a", "https://github.com/SlopDotCash/SlopDotCash/pull/12"),
      row("b", "https://github.com/slopdotcash/slopdotcash/pull/12"),
      row("c", "https://github.com/slopdotcash/slopdotcash/pull/13"),
      row("d", "https://example.com/Review"),
      row("e", "https://example.com/review"),
    ], identity);
    expect(counted.map((entry) => entry.id).sort()).toEqual(["a", "c", "d", "e"]);
  });
});
