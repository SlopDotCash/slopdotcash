// spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"
import { describe, expect, test } from "vitest";
import { countedAwards, reviewIdentityOf } from "../src/kernels/acceptedWork.ts";
import type { Revision } from "../src/kernels/records/canonical.ts";

function reviewRevision(key: string, amount: number, sourceUrl: string): Revision {
  return {
    id: key,
    previous: null,
    recordedAt: "2026-12-01T00:00:00.000Z",
    sourceDigest: "digest",
    sourceRule: "rule",
    award: {
      key,
      actor: { id: "U_reviewer", login: "reviewer" },
      projectId: "slop",
      category: "substantive-review",
      amount,
      occurredAt: "2026-12-01T00:00:00.000Z",
      sourceId: key,
      sourceUrl,
      workUnitId: key,
      provisional: false,
    },
  };
}

const reviewIdentity = (url: string) => reviewIdentityOf(url, () => undefined);

describe("countedAwards review URL identity", () => {
  test("counts one review when only one source URL carries a review fragment", () => {
    const counted = countedAwards(
      [
        reviewRevision("a", 30, "https://github.com/SlopDotCash/slopdotcash/pull/12#pullrequestreview-34"),
        reviewRevision("b", 90, "https://github.com/slopdotcash/slopdotcash/pull/12#issuecomment-56"),
      ],
      reviewIdentity,
    );
    expect(counted.map((row) => row.award.amount)).toEqual([90]);
  });

  test("still counts reviews of different pull requests separately", () => {
    const counted = countedAwards(
      [
        reviewRevision("a", 30, "https://github.com/slopdotcash/slopdotcash/pull/12#pullrequestreview-34"),
        reviewRevision("b", 90, "https://github.com/slopdotcash/slopdotcash/pull/13#issuecomment-56"),
      ],
      reviewIdentity,
    );
    expect(counted.map((row) => row.award.amount)).toEqual([30, 90]);
  });
});
