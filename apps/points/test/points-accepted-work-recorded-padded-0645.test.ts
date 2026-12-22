// spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"
import { describe, expect, it } from "vitest";
import { countedAwards, latestRevisions, reviewIdentityOf } from "../src/kernels/acceptedWork.ts";

const row = (category: string, extra: Record<string, unknown> = {}) => ({
  id: `r-${category}`,
  previous: null,
  recordedAt: "2026-12-01T00:00:00.000Z",
  sourceDigest: "d",
  sourceRule: "rule",
  award: {
    key: "k1",
    actor: { id: "1", login: "alpha" },
    projectId: "alpha",
    category,
    amount: 10,
    occurredAt: "2026-12-01T00:00:00.000Z",
    sourceId: "s1",
    sourceUrl: "https://github.com/alpha/beta/pull/1#pullrequestreview-1",
    workUnitId: "wu_1",
    provisional: false,
  },
  ...extra,
});

describe("accepted work recording spelling", () => {
  it("names padded accepted work the same as ordinary work", () => {
    expect(reviewIdentityOf(" https://github.com/Alpha/Beta/pull/1#PullRequestReview-1 ", (repo) => (repo === "alpha/beta" ? "repo-1" : undefined)))
      .toBe("repo-1/pull/1");
    expect(latestRevisions([row("micro"), { ...row("micro"), award: { ...row("micro").award, key: " k1 " } }])).toHaveLength(1);
    expect(countedAwards([row(" Slopbot-Penalty ")], () => undefined)).toHaveLength(0);
    const assessed = (workUnitId: string) => ({
      ...row("micro"),
      award: { ...row("micro").award, workUnitId },
      decision: { sourceId: " Value:1 ", effectiveAt: "2026-12-02T00:00:00.000Z", reason: "r", delta: 0 },
    });
    expect(countedAwards([assessed("wu_1"), assessed("wu_2")], () => undefined)).toHaveLength(1);
    const evaluated = { ...row(" Evaluated-Contribution "), award: { ...row("x").award, category: " Evaluated-Contribution ", actor: { id: " 1 ", login: "alpha" } } };
    expect(countedAwards([evaluated, row(" Substantive-Review ")], () => "alpha/beta/pull/1")).toHaveLength(1);
  });

  it("still names ordinary accepted work as before", () => {
    expect(countedAwards([row("micro")], () => undefined)).toHaveLength(1);
    expect(countedAwards([row("slopbot-penalty")], () => undefined)).toHaveLength(0);
    expect(reviewIdentityOf("https://github.com/alpha/beta/pull/1#pullrequestreview-1", () => undefined)).toBe("alpha/beta/pull/1");
    expect(reviewIdentityOf("https://example.com/alpha/beta/pull/1#pullrequestreview-1", () => undefined)).toBeUndefined();
  });
});
